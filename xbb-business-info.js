// business-info 分组的精线索企业数据查询命令共用：参数声明、请求体组装、类型校验与结果行映射
import { getRuntimeConfig, requestGateway } from './xbb-http.js';

export const BUSINESS_INFO_COLUMNS = ['requestId', 'data', 'code', 'msg'];

const MISSING_TOKEN_MESSAGE = '缺少有效token，请先执行 xbbcli auth login 或 xbbcli token-set';

export function makeBusinessInfoArgs({ typeHelp, typeDefault, subTypeDefault }) {
  const typeArg = { name: 'type', type: 'int', help: typeHelp };
  if (typeDefault !== undefined) typeArg.default = typeDefault;

  const subTypeArg = {
    name: 'subType',
    type: 'int',
    help: subTypeDefault === undefined
      ? '查询子类型（必填），与 --type 成对使用；编号见 README 精线索 type/subType 对照表'
      : '查询子类型（可选，默认 1），与 --type 成对使用；编号见 README 精线索 type/subType 对照表',
  };
  if (subTypeDefault !== undefined) subTypeArg.default = subTypeDefault;

  return [
    { name: 'companyName', type: 'str', help: '公司名称（必填）；--queryType 2 时传统一社会信用代码' },
    typeArg,
    subTypeArg,
    { name: 'queryType', type: 'str', default: '', help: '名称类型：1 企业名称（默认）、2 统一社会信用代码' },
    { name: 'requestId', type: 'str', default: '', help: '请求ID：同一轮查询透传同一值，不传或传 <=0 由服务端按秒级时间戳生成' },
    { name: 'userId', type: 'str', default: '', help: '操作人员工ID（可选，同时作为请求头 userId）' },
    { name: 'raw', type: 'bool', default: false, help: '输出接口返回的原文' },
    { name: 'debug', type: 'bool', default: false, help: '输出请求体和返回体调试信息' },
  ];
}

function makeErrorRow(code, msg) {
  return [{
    requestId: '',
    data: '',
    code,
    msg,
  }];
}

function makeSuccessRow(data) {
  const result = data.result || {};
  return [{
    requestId: result.requestId ?? '',
    data: JSON.stringify(result.data ?? null),
    code: data.code ?? '',
    msg: data.msg || '',
  }];
}

function getValidationError({ kwargs, corpid, token, allowedTypes, label }) {
  if (!corpid) {
    return { code: 'NO_CORPID', msg: MISSING_TOKEN_MESSAGE };
  }
  if (!token) {
    return { code: 'NO_TOKEN', msg: MISSING_TOKEN_MESSAGE };
  }

  const companyName = String(kwargs.companyName ?? '').trim();
  if (!companyName) {
    return { code: 'NO_COMPANY_NAME', msg: '缺少 --companyName' };
  }

  const queryTypeRaw = String(kwargs.queryType ?? '').trim();
  if (queryTypeRaw !== '' && ![1, 2].includes(Number(queryTypeRaw))) {
    return { code: 'INVALID_QUERY_TYPE', msg: '--queryType 只能为 1（企业名称）或 2（统一社会信用代码）' };
  }

  const typeRaw = String(kwargs.type ?? '').trim();
  if (typeRaw === '' || !Number.isInteger(Number(typeRaw))) {
    return { code: 'NO_TYPE', msg: '缺少 --type' };
  }
  const type = Number(typeRaw);
  if (!allowedTypes.includes(type)) {
    return { code: 'INVALID_TYPE', msg: `--type ${type} 不属于${label}可用类型：${allowedTypes.join('/')}` };
  }

  const subTypeRaw = String(kwargs.subType ?? '').trim();
  if (subTypeRaw === '' || !Number.isInteger(Number(subTypeRaw)) || Number(subTypeRaw) <= 0) {
    return { code: 'NO_SUBTYPE', msg: '缺少 --subType（正整数）' };
  }

  const requestIdRaw = String(kwargs.requestId ?? '').trim();
  if (requestIdRaw !== '' && !Number.isInteger(Number(requestIdRaw))) {
    return { code: 'INVALID_REQUEST_ID', msg: '--requestId 必须为整数' };
  }

  return null;
}

function buildPayload(kwargs, corpid) {
  const payload = {
    corpid,
    companyName: String(kwargs.companyName).trim(),
    type: Number(kwargs.type),
    subType: Number(kwargs.subType),
  };

  const runtimeUserId = String(kwargs.userId ?? '').trim();
  if (runtimeUserId) payload.userId = runtimeUserId;

  if (String(kwargs.queryType ?? '') !== '') {
    payload.queryType = Number(kwargs.queryType);
  }

  const requestId = Number(kwargs.requestId);
  if (Number.isInteger(requestId) && requestId > 0) {
    payload.requestId = requestId;
  }

  return payload;
}

// 三个精线索接口的调用流程完全一致，差异只有 apiPath、允许的 type 集合与提示文案
export async function runBusinessInfoQuery({ kwargs, apiPath, allowedTypes, label }) {
  const debug = Boolean(kwargs.debug);
  const { corpid, token, baseUrl, userId } = getRuntimeConfig();

  const validationError = getValidationError({ kwargs, corpid, token, allowedTypes, label });
  if (validationError) {
    return makeErrorRow(validationError.code, validationError.msg);
  }

  const payload = buildPayload(kwargs, corpid);
  const gateway = await requestGateway({
    baseUrl,
    apiPath,
    payload,
    token,
    userId: payload.userId || userId,
    debug,
  });
  if (!gateway.ok) return makeErrorRow(gateway.code, gateway.msg);
  if (kwargs.raw) return [{ raw: gateway.responseBody }];
  if (gateway.data.code !== 1) {
    return makeErrorRow(gateway.data.code ?? '', gateway.data.msg ?? '未知错误');
  }

  return makeSuccessRow(gateway.data);
}
