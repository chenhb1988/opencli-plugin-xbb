import { cli, Strategy } from './xbb-registry.js';
import { BUSINESS_INFO_COLUMNS, makeBusinessInfoArgs, runBusinessInfoQuery } from './xbb-business-info.js';

const API_PATH = '/pro/v2/api/jingxiansuo/customerPanorama';
const ALLOWED_TYPES = [1, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18];

cli({
  site: 'xbb',
  name: 'business-info-panorama',
  group: 'business-info',
  description: '精线索客户全景查询：工商/许可/网站/应用/媒体/招聘/知识产权/招投标/资质/荣誉/海关/标准/年报/对外投资',
  strategy: Strategy.PUBLIC,
  access: 'read',
  browser: false,
  domain: 'proapi.xbongbong.com',
  args: makeBusinessInfoArgs({
    typeHelp: '查询主类型（必填）：1 基本信息、2 行政许可、5 网站信息、7 应用信息、8 媒体信息、9 招聘信息、10 知识产权、11 招投标、12 资质证书、13 荣誉信息、14 海关信息、15 标准信息、17 年报、18 对外投资',
  }),
  columns: BUSINESS_INFO_COLUMNS,
  func: async function (kwargs) {
    return runBusinessInfoQuery({
      kwargs,
      apiPath: API_PATH,
      allowedTypes: ALLOWED_TYPES,
      label: '客户全景查询',
    });
  },
});
