import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 验证可选数值参数声明为 type:'str', default:'' 后的端到端序列化行为：
// 未传参时不写入请求体；显式传 0 时按数字 0 写入。
// 同时回归列表筛选 --symbol / conditions[].symbol 的合法值校验：非法值直接返回 INVALID_SYMBOL、不发请求。
// 用本地 mock HTTP 服务器接收请求体，避免对真实 API 发起写操作。
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temporaryHome = fs.mkdtempSync(path.join(os.tmpdir(), 'xbb-optional-numeric-test-'));
fs.mkdirSync(path.join(temporaryHome, '.xbbcli'), { recursive: true });

const receivedBodies = [];
const receivedUrls = [];
const receivedHeaders = [];
const server = http.createServer((request, response) => {
  let body = '';
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () => {
    receivedBodies.push(JSON.parse(body));
    receivedUrls.push(request.url);
    receivedHeaders.push(request.headers);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ code: 1, msg: 'ok', result: { dataId: 1 } }));
  });
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

fs.writeFileSync(path.join(temporaryHome, '.xbbcli', 'config.env'), JSON.stringify([
  {
    corpid: 'xbb-optional-numeric-test',
    token: 'test-token',
    userId: 'test-user-id',
    baseurl: `http://127.0.0.1:${port}`,
    enable: true,
  },
]));
// 预置字段缓存，--attr 校验不再触发 form/get 请求，保证每个用例只有一次列表请求
fs.writeFileSync(path.join(temporaryHome, '.xbbcli', 'xbb-optional-numeric-test.form-fields.json'), JSON.stringify({
  572924: { attrs: ['text_1', 'date_1'], updatedAt: Date.now() },
}));

const childEnvironment = { ...process.env, USERPROFILE: temporaryHome, HOME: temporaryHome };
for (const name of Object.keys(childEnvironment)) {
  if (name.startsWith('XBB_')) delete childEnvironment[name];
}

function runCommand(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(repositoryRoot, 'bin', 'xbbcli.js'), ...args, '-f', 'json'], {
      cwd: repositoryRoot,
      env: childEnvironment,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

async function captureBody(label, args) {
  const before = receivedBodies.length;
  const result = await runCommand(args);
  assert.equal(receivedBodies.length, before + 1, `${label}: expected exactly one HTTP request (stderr: ${result.stderr})`);
  return receivedBodies[receivedBodies.length - 1];
}

async function expectNoRequest(label, args) {
  const before = receivedBodies.length;
  const result = await runCommand(args);
  assert.equal(receivedBodies.length, before, `${label}: must not send a request (stderr: ${result.stderr})`);
  return JSON.parse(result.stdout)[0];
}

let passed = 0;

function report(label) {
  passed += 1;
  console.log(`ok ${passed} - ${label}`);
}

try {
  // communicate-plan-add：formId 可选
  const planDefault = await captureBody('communicate-plan-add default', [
    'communicate-plan-add', '--dataList', '{"text_1":"test"}',
  ]);
  assert.equal(Object.hasOwn(planDefault, 'formId'), false, 'request body must not contain formId when --formId is omitted');
  report('communicate-plan-add omits formId when --formId is not provided');
  assert.equal(planDefault.corpid, 'xbb-optional-numeric-test');
  assert.deepEqual(planDefault.dataList, { text_1: 'test' });

  const planZero = await captureBody('communicate-plan-add formId=0', [
    'communicate-plan-add', '--dataList', '{"text_1":"test"}', '--formId', '0',
  ]);
  assert.equal(planZero.formId, 0, '--formId 0 must be serialized as the number 0');
  report('communicate-plan-add writes formId: 0 when --formId 0 is provided');

  // stage-jump：reasonId 可选
  const stageArgs = ['--formId', '4885596', '--businessType', '301', '--saasMark', '1', '--dataId', '1', '--toStageId', '2', '--stageProcessId', '3'];
  const stageDefault = await captureBody('stage-jump default', ['stage-jump', ...stageArgs]);
  assert.equal(Object.hasOwn(stageDefault, 'reasonId'), false, 'request body must not contain reasonId when --reasonId is omitted');
  report('stage-jump omits reasonId when --reasonId is not provided');
  assert.equal(stageDefault.toStageId, 2);

  const stageZero = await captureBody('stage-jump reasonId=0', ['stage-jump', ...stageArgs, '--reasonId', '0']);
  assert.equal(stageZero.reasonId, 0, '--reasonId 0 must be serialized as the number 0');
  report('stage-jump writes reasonId: 0 when --reasonId 0 is provided');

  // work-order-handover：retainMainUser 可选
  const handoverArgs = ['--formId', '4885594', '--dataIdList', '[1]', '--businessUserId', 'test-user'];
  const handoverDefault = await captureBody('work-order-handover default', ['work-order-handover', ...handoverArgs]);
  assert.equal(Object.hasOwn(handoverDefault, 'retainMainUser'), false, 'request body must not contain retainMainUser when --retainMainUser is omitted');
  report('work-order-handover omits retainMainUser when --retainMainUser is not provided');
  assert.deepEqual(handoverDefault.dataIdList, [1]);

  const handoverZero = await captureBody('work-order-handover retainMainUser=0', ['work-order-handover', ...handoverArgs, '--retainMainUser', '0']);
  assert.equal(handoverZero.retainMainUser, 0, '--retainMainUser 0 must be serialized as the number 0');
  report('work-order-handover writes retainMainUser: 0 when --retainMainUser 0 is provided');

  // lead-list：isPublic 可选
  const leadDefault = await captureBody('lead-list default', ['lead-list', '--formId', '4885596']);
  assert.equal(Object.hasOwn(leadDefault, 'isPublic'), false, 'request body must not contain isPublic when --isPublic is omitted');
  report('lead-list omits isPublic when --isPublic is not provided');
  assert.equal(leadDefault.formId, 4885596);

  const leadZero = await captureBody('lead-list isPublic=0', ['lead-list', '--formId', '4885596', '--isPublic', '0']);
  assert.equal(leadZero.isPublic, 0, '--isPublic 0 must be serialized as the number 0');
  report('lead-list writes isPublic: 0 when --isPublic 0 is provided');

  // X-Client-Source：激活公司未配置 channel 时默认 xbbcli；配置 channel 后取该值
  assert.equal(receivedHeaders.at(-1)['x-client-source'], 'xbbcli');
  report('requests default X-Client-Source to xbbcli');

  fs.writeFileSync(path.join(temporaryHome, '.xbbcli', 'config.env'), JSON.stringify([
    {
      corpid: 'xbb-optional-numeric-test',
      token: 'test-token',
      userId: 'test-user-id',
      baseurl: `http://127.0.0.1:${port}`,
      enable: true,
      channel: 'test-channel',
    },
  ]));
  await captureBody('lead-list channel header', ['lead-list', '--formId', '4885596']);
  assert.equal(receivedHeaders.at(-1)['x-client-source'], 'test-channel');
  report('requests use the active company channel for X-Client-Source');

  // business-info panorama：queryType / requestId / userId 可选，type/subType 必填
  const panoramaDefault = await captureBody('business-info-panorama default', [
    'business-info', 'panorama', '--companyName', '测试公司', '--type', '1', '--subType', '4',
  ]);
  assert.equal(receivedUrls.at(-1), '/pro/v2/api/jingxiansuo/customerPanorama');
  assert.equal(panoramaDefault.type, 1);
  assert.equal(panoramaDefault.subType, 4);
  assert.equal(Object.hasOwn(panoramaDefault, 'queryType'), false, 'request body must not contain queryType when --queryType is omitted');
  assert.equal(Object.hasOwn(panoramaDefault, 'requestId'), false, 'request body must not contain requestId when --requestId is omitted');
  assert.equal(Object.hasOwn(panoramaDefault, 'userId'), false, 'request body must not contain userId when --userId is omitted');
  report('business-info-panorama omits queryType/requestId/userId when not provided');

  const panoramaFull = await captureBody('business-info-panorama queryType/requestId', [
    'business-info', 'panorama', '--companyName', '91330100799655058B', '--queryType', '2',
    '--type', '1', '--subType', '4', '--requestId', '1795420800', '--userId', 'test-user-2',
  ]);
  assert.equal(panoramaFull.queryType, 2, '--queryType 2 must be serialized as the number 2');
  assert.equal(panoramaFull.requestId, 1795420800, '--requestId must be serialized as a number');
  assert.equal(panoramaFull.userId, 'test-user-2');
  report('business-info-panorama writes queryType/requestId/userId when provided');

  const panoramaZero = await captureBody('business-info-panorama requestId=0', [
    'business-info', 'panorama', '--companyName', '测试公司', '--type', '1', '--subType', '4', '--requestId', '0',
  ]);
  assert.equal(Object.hasOwn(panoramaZero, 'requestId'), false, '--requestId 0 must be omitted so the server generates one');
  report('business-info-panorama omits requestId when it is <= 0');

  await captureBody('business-info-purchasing-power', [
    'business-info', 'purchasing-power', '--companyName', '测试公司', '--type', '4', '--subType', '16',
  ]);
  assert.equal(receivedUrls.at(-1), '/pro/v2/api/jingxiansuo/customerPurchasingPower');
  report('business-info-purchasing-power posts to customerPurchasingPower');

  const contactPhone = await captureBody('business-info-contact-phone default', [
    'business-info', 'contact-phone', '--companyName', '测试公司',
  ]);
  assert.equal(receivedUrls.at(-1), '/pro/v2/api/jingxiansuo/customerContactPhone');
  assert.equal(contactPhone.type, 16, 'contact-phone must default --type to 16');
  assert.equal(contactPhone.subType, 1, 'contact-phone must default --subType to 1');
  report('business-info-contact-phone defaults type=16/subType=1');

  const contactPhoneOverride = await captureBody('business-info-contact-phone override', [
    'business-info', 'contact-phone', '--companyName', '测试公司', '--type', '16', '--subType', '2',
  ]);
  assert.equal(contactPhoneOverride.subType, 2, 'explicit --subType must override the default');
  report('business-info-contact-phone honors explicit --subType');

  const badTypeRow = await expectNoRequest('business-info-panorama type 16', [
    'business-info', 'panorama', '--companyName', '测试公司', '--type', '16', '--subType', '1',
  ]);
  assert.equal(badTypeRow.code, 'INVALID_TYPE');
  report('business-info-panorama rejects a type outside the interface');

  const badQueryTypeRow = await expectNoRequest('business-info-panorama queryType 3', [
    'business-info', 'panorama', '--companyName', '测试公司', '--queryType', '3', '--type', '1', '--subType', '4',
  ]);
  assert.equal(badQueryTypeRow.code, 'INVALID_QUERY_TYPE');
  report('business-info-panorama rejects queryType other than 1/2');

  // 列表筛选 symbol 校验：非法值返回 INVALID_SYMBOL 且不发请求（服务端会静默忽略并返回全量数据）
  const invalidSymbolRow = await expectNoRequest('customer-list invalid --symbol', [
    'customer-list', '--formId', '572924', '--attr', 'text_1', '--value', '1', '--symbol', 'equal2',
  ]);
  assert.equal(invalidSymbolRow.code, 'INVALID_SYMBOL');
  report('customer-list rejects an invalid --symbol without sending a request');

  const invalidConditionsSymbolRow = await expectNoRequest('customer-list invalid conditions symbol', [
    'customer-list', '--formId', '572924', '--conditions', '[{"attr":"text_1","value":["1"],"symbol":"equal2"}]',
  ]);
  assert.equal(invalidConditionsSymbolRow.code, 'INVALID_SYMBOL');
  report('customer-list rejects an invalid symbol inside --conditions');

  const inBody = await captureBody('customer-list --symbol in', [
    'customer-list', '--formId', '572924', '--attr', 'text_1', '--value', '1', '--symbol', 'in',
  ]);
  assert.deepEqual(inBody.conditions, [{ attr: 'text_1', value: ['1'], symbol: 'in' }]);
  report('customer-list serializes a valid --symbol');

  const rangeBody = await captureBody('customer-list --conditions range', [
    'customer-list', '--formId', '572924', '--conditions', '[{"attr":"date_1","value":[1,2],"symbol":"range"}]',
  ]);
  assert.deepEqual(rangeBody.conditions, [{ attr: 'date_1', value: [1, 2], symbol: 'range' }]);
  report('customer-list accepts a valid symbol inside --conditions');

  console.log(`optional numeric args test passed (${passed} assertions).`);
} finally {
  server.close();
  fs.rmSync(temporaryHome, { recursive: true, force: true });
}
