import { cli, Strategy } from './xbb-registry.js';
import { BUSINESS_INFO_COLUMNS, makeBusinessInfoArgs, runBusinessInfoQuery } from './xbb-business-info.js';

const API_PATH = '/pro/v2/api/jingxiansuo/customerPurchasingPower';
const ALLOWED_TYPES = [3, 4];

cli({
  site: 'xbb',
  name: 'business-info-purchasing-power',
  group: 'business-info',
  description: '精线索客户购买力查询：税务信息与风险信息（经营异常、行政处罚、司法、被执行、失信、破产等）',
  strategy: Strategy.PUBLIC,
  access: 'read',
  browser: false,
  domain: 'proapi.xbongbong.com',
  args: makeBusinessInfoArgs({
    typeHelp: '查询主类型（必填）：3 税务信息、4 风险信息',
  }),
  columns: BUSINESS_INFO_COLUMNS,
  func: async function (kwargs) {
    return runBusinessInfoQuery({
      kwargs,
      apiPath: API_PATH,
      allowedTypes: ALLOWED_TYPES,
      label: '客户购买力查询',
    });
  },
});
