import { cli, Strategy } from './xbb-registry.js';
import { BUSINESS_INFO_COLUMNS, makeBusinessInfoArgs, runBusinessInfoQuery } from './xbb-business-info.js';

const API_PATH = '/pro/v2/api/jingxiansuo/customerContactPhone';
const ALLOWED_TYPES = [16];

cli({
  site: 'xbb',
  name: 'business-info-contact-phone',
  group: 'business-info',
  description: '精线索客户关键联系人电话查询：企业联系信息',
  strategy: Strategy.PUBLIC,
  access: 'read',
  browser: false,
  domain: 'proapi.xbongbong.com',
  args: makeBusinessInfoArgs({
    typeHelp: '查询主类型（可选，默认 16 联系方式）',
    typeDefault: 16,
    subTypeDefault: 1,
  }),
  columns: BUSINESS_INFO_COLUMNS,
  func: async function (kwargs) {
    return runBusinessInfoQuery({
      kwargs,
      apiPath: API_PATH,
      allowedTypes: ALLOWED_TYPES,
      label: '客户关键联系人电话查询',
    });
  },
});
