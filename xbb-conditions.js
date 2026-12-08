import fs from 'node:fs';
import path from 'node:path';
import { requestGateway } from './xbb-http.js';
import { getFormFieldsFile } from './xbb-token-store.js';
import { resolveFormIdByBusinessType } from './xbb-form-example.js';

const FORM_GET_API_PATH = '/pro/v2/api/form/get';
const FORM_FIELDS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// 官方列表筛选条件支持的 symbol 全集；不同字段类型只允许其中一部分（见 README 列表筛选条件）
// 服务端对格式错误的 conditions 会直接忽略筛选并返回全量数据，因此 CLI 在发请求前先校验
export const CONDITION_SYMBOLS = Object.freeze([
  'equal',
  'noequal',
  'in',
  'noin',
  'like',
  'nolike',
  'empty',
  'noempty',
  'greatethan',
  'greaterequal',
  'lessthan',
  'lessequal',
  'range',
  'include',
  'allinclude',
]);

export const SYMBOL_HELP = `筛选操作符，默认 equal；可选 ${CONDITION_SYMBOLS.join('/')}`;

function assertConditionSymbol(symbol, where) {
  const value = String(symbol);
  if (!CONDITION_SYMBOLS.includes(value)) {
    throw new Error(`INVALID_SYMBOL:${where} 不支持「${value}」，可选：${CONDITION_SYMBOLS.join('/')}`);
  }
}

// 列表命令共用：conditions 集合组装，--conditions 优先，其次 --attr/--value 组合
export function buildConditions(kwargs, { normalizeValue = (value) => String(value) } = {}) {
  if (typeof kwargs.conditions === 'string' && kwargs.conditions.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(kwargs.conditions);
    } catch {
      throw new Error('INVALID_CONDITIONS:conditions 必须是 JSON 数组');
    }
    if (!Array.isArray(parsed)) {
      throw new Error('INVALID_CONDITIONS:conditions 必须是 JSON 数组');
    }
    parsed.forEach((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error(`INVALID_CONDITIONS:conditions[${index}] 必须是对象`);
      }
      if (item.symbol !== undefined) {
        assertConditionSymbol(item.symbol, `conditions[${index}].symbol`);
      }
    });
    return parsed;
  }

  const hasAttr = Boolean(kwargs.attr);
  const hasValue = Boolean(kwargs.value);
  if (hasAttr !== hasValue) {
    throw new Error('INVALID_CONDITION:--attr 与 --value 需同时提供（attr 为表单字段编码，如 text_1）');
  }
  if (!hasAttr) {
    return [];
  }

  const symbol = String(kwargs.symbol || 'equal');
  assertConditionSymbol(symbol, '--symbol');

  return [{
    attr: String(kwargs.attr),
    value: [normalizeValue(kwargs.value)],
    symbol,
  }];
}

// 用表单字段解释接口校验 --attr 是否为该表单的有效字段；无法确定表单（缓存缺失/多个候选）时跳过校验
// 字段集合按 corpid + formId 缓存到 ~/.xbbcli/<corpid>.form-fields.json，过期或 auth-refresh-cache 后重新请求
export async function validateAttrField(kwargs, { businessType, corpid, token, baseUrl, userId, debug }) {
  const attr = String(kwargs.attr ?? '').trim();
  if (!attr || String(kwargs.conditions ?? '').trim()) {
    return null;
  }

  let formId = Number(kwargs.formId || 0);
  if (!(Number.isInteger(formId) && formId > 0)) {
    const resolved = resolveFormIdByBusinessType(corpid, businessType, '表单');
    if (!resolved.formId) {
      return null;
    }
    formId = resolved.formId;
  }

  let attrs = readCachedFormAttrs(corpid, formId, debug);
  if (!attrs) {
    const gateway = await requestGateway({
      baseUrl,
      apiPath: FORM_GET_API_PATH,
      payload: { corpid, formId },
      token,
      userId,
      debug,
    });
    if (!gateway.ok) {
      return { code: gateway.code, msg: gateway.msg };
    }
    if (gateway.data.code !== 1) {
      return { code: gateway.data.code ?? '', msg: gateway.data.msg ?? '未知错误' };
    }

    const explainList = Array.isArray(gateway.data.result?.explainList) ? gateway.data.result.explainList : [];
    attrs = explainList.map((item) => String(item?.attr ?? '').trim()).filter(Boolean);
    writeCachedFormAttrs(corpid, formId, attrs, debug);
  }

  if (!new Set(attrs).has(attr)) {
    return {
      code: 'INVALID_ATTR',
      msg: `--attr ${attr} 的值必须是有效的字段名称；可用 xbbcli form-get --formId ${formId} 查看该表单的有效字段`,
    };
  }

  return null;
}

function readCachedFormAttrs(corpid, formId, debug) {
  try {
    const file = getFormFieldsFile(corpid);
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    const entry = parsed?.[String(formId)];
    if (!entry || !Array.isArray(entry.attrs) || !(Number(entry.updatedAt) > 0)) {
      return null;
    }
    if (Date.now() - Number(entry.updatedAt) > FORM_FIELDS_CACHE_TTL_MS) {
      return null;
    }
    if (debug) process.stderr.write(`[debug] FormFieldsCache: hit formId=${formId}\n`);
    return entry.attrs;
  } catch {
    return null;
  }
}

function writeCachedFormAttrs(corpid, formId, attrs, debug) {
  try {
    const file = getFormFieldsFile(corpid);
    let all = {};
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        all = parsed;
      }
    } catch {
      all = {};
    }

    const now = Date.now();
    for (const [key, entry] of Object.entries(all)) {
      if (!entry || !(Number(entry.updatedAt) > 0) || now - Number(entry.updatedAt) > FORM_FIELDS_CACHE_TTL_MS) {
        delete all[key];
      }
    }
    all[String(formId)] = { attrs, updatedAt: now };

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(all, null, 2) + '\n', 'utf8');
    if (debug) process.stderr.write(`[debug] FormFieldsCache: write formId=${formId}\n`);
  } catch {
    // 缓存不可写时降级为每次都请求，不影响校验结果
  }
}
