import { cli, Strategy } from './xbb-registry.js';
import { getRuntimeConfig, requestGateway, createPagination } from './xbb-http.js';
import { buildConditions, validateAttrField, SYMBOL_HELP } from './xbb-conditions.js';

const WORK_TIME_RECORD_LIST_API_PATH = '/pro/v2/api/workTimeRecord/list';
const MISSING_TOKEN_MESSAGE = '缺少有效token，请先执行 xbbcli auth login 或 xbbcli token-set';
const pagination = createPagination();

function buildPayload(kwargs, corpid) {
  const payload = {
    corpid,
    page: Number(kwargs.page || 1),
    pageSize: Number(kwargs.pageSize || 20),
  };

  const userId = String(kwargs.userId || '');
  if (userId) {
    payload.userId = userId;
  }

  const viewApproval = String(kwargs.viewApproval ?? '');
  if (viewApproval !== '') {
    payload.viewApproval = Number(viewApproval);
  }

  const conditions = buildConditions(kwargs);
  if (conditions.length) {
    payload.conditions = conditions;
  }

  return payload;
}

function getValidationError(payload, token) {
  if (!payload.corpid) {
    return { code: 'NO_CORPID', msg: '缺少有效token，请先执行 xbbcli auth login 或 xbbcli token-set' };
  }
  if (!token) {
    return { code: 'NO_TOKEN', msg: MISSING_TOKEN_MESSAGE };
  }

  return null;
}

function makeErrorRow(code, msg) {
  return [{
    rank: '',
    dataId: '',
    formId: '',
    serialNo: '',
    creatorId: '',
    ownerId: '',
    coUserId: '',
    addTime: '',
    updateTime: '',
    data: '',
    code,
    msg,
  }];
}

function makeSuccessRows(list, kwargs) {
  return list.map((item, index) => ({
    rank: index + 1,
    dataId: item.dataId || '',
    formId: item.formId || '',
    serialNo: item.data?.serialNo || '',
    creatorId: item.data?.creatorId || '',
    ownerId: Array.isArray(item.data?.ownerId) ? JSON.stringify(item.data.ownerId) : (item.data?.ownerId || ''),
    coUserId: Array.isArray(item.data?.coUserId) ? JSON.stringify(item.data.coUserId) : (item.data?.coUserId || ''),
    addTime: item.addTime || '',
    updateTime: item.updateTime || '',
    data: JSON.stringify(item.data || {}),
    code: '',
    msg: '',
  }));
}

cli({
  site: 'xbb',
  name: 'work-time-record-list',
  group: 'work-time-record',
  description: '工时记录列表接口（businessType: 21100）',
  strategy: Strategy.PUBLIC,
  access: 'read',
  browser: false,
  domain: 'proapi.xbongbong.com',
  args: [
    { name: 'userId', type: 'str', default: '', help: '操作人id（可选）' },
    { name: 'viewApproval', type: 'str', default: '', help: '是否查询审批中数据，1是，0否' },
    { name: 'conditions', type: 'str', default: '', help: '条件集合 JSON 字符串' },
    { name: 'attr', type: 'str', default: '', help: '筛选字段 attr，例如 text_1' },
    { name: 'value', type: 'str', default: '', help: '筛选值，和 --attr 配合使用' },
    { name: 'symbol', type: 'str', default: 'equal', help: SYMBOL_HELP },
    { name: 'page', type: 'int', default: 1, help: '页码' },
    { name: 'pageSize', type: 'int', default: 20, help: '每页数量（最大100）' },
    { name: 'debug', type: 'bool', default: false, help: '输出请求体和返回体调试信息' },
    { name: 'raw', type: 'bool', default: false, help: '输出接口返回的原文' },
  ],
  columns: ['rank', 'dataId', 'formId', 'serialNo', 'creatorId', 'ownerId', 'coUserId', 'addTime', 'updateTime', 'data', 'code', 'msg'],
  footerExtra: pagination.footerExtra,
  func: async function (kwargs) {
    const debug = Boolean(kwargs.debug);
    const { corpid, token, baseUrl, userId } = getRuntimeConfig();
    let payload;
    try {
      payload = buildPayload(kwargs, corpid);
    } catch (error) {
      const message = String(error?.message || error);
      const separatorIndex = message.indexOf(':');
      const code = separatorIndex > 0 ? message.slice(0, separatorIndex) : 'INVALID_CONDITIONS';
      const detail = separatorIndex > 0 ? message.slice(separatorIndex + 1) : message;
      return makeErrorRow(code, detail);
    }

    const validationError = getValidationError(payload, token);
    if (validationError) {
      return makeErrorRow(validationError.code, validationError.msg);
    }

    const attrError = await validateAttrField(kwargs, {
      businessType: '21100',
      corpid,
      token,
      baseUrl,
      userId,
      debug,
    });
    if (attrError) return makeErrorRow(attrError.code, attrError.msg);

    const gateway = await requestGateway({
      baseUrl,
      apiPath: WORK_TIME_RECORD_LIST_API_PATH,
      payload,
      token,
      userId,
      debug,
    });
    if (!gateway.ok) return makeErrorRow(gateway.code, gateway.msg);
    pagination.update(gateway.data);
    if (kwargs.raw) return [{ raw: gateway.responseBody }];
    if (gateway.data.code !== 1) {
      return makeErrorRow(gateway.data.code ?? '', gateway.data.msg ?? '未知错误');
    }

    const list = Array.isArray(gateway.data.result?.list) ? gateway.data.result.list : [];
    if (!list.length) {
      return makeErrorRow('NO_DATA', '接口成功，但 list 为空');
    }

    return makeSuccessRows(list, kwargs);
  },
});
