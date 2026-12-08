import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cli, Strategy } from './xbb-registry.js';

const CONFIG_DIR = path.join(os.homedir(), '.xbbcli');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.env');
const BACKUP_FILE = path.join(CONFIG_DIR, 'config.env.bak');

function trim(value) {
  return String(value ?? '').trim();
}

function readCompanies() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (Array.isArray(parsed)) {
      return parsed.filter((item) => item && typeof item === 'object');
    }
    if (parsed && Array.isArray(parsed.companies)) {
      return parsed.companies.filter((item) => item && typeof item === 'object');
    }
    if (parsed && parsed.corpid) {
      const { corpid, token, baseurl, userId } = parsed;
      return [{ corpid, token, baseurl, userId, enable: true }];
    }
    return [];
  } catch {
    return [];
  }
}

function writeCompanies(companies) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(companies, null, 2) + '\n', 'utf8');
}

function createRow(fields) {
  return [{
    status: '',
    message: '',
    configFile: CONFIG_FILE,
    backupFile: '',
    corpid: '',
    corpName: '',
    userId: '',
    companyCount: '',
    hasActive: '',
    code: '',
    msg: '',
    ...fields,
  }];
}

function previewCorpids(companies) {
  const names = companies.slice(0, 3).map((item) => trim(item.corpid)).filter(Boolean);
  return names.join(', ') + (companies.length > 3 ? ' …' : '');
}

async function authLogout(kwargs) {
  const companies = readCompanies();
  const index = companies.findIndex((item) => item && item.enable === true);

  if (kwargs.debug) {
    process.stderr.write(`[debug] ConfigFile: ${CONFIG_FILE}\n[debug] BackupFile: ${BACKUP_FILE}\n[debug] Companies: ${companies.length}\n[debug] EnabledIndex: ${index}\n`);
  }

  if (index === -1) {
    const scope = companies.length
      ? `本地共 ${companies.length} 家公司（${previewCorpids(companies)}）且均未启用；要登出某家请先用 xbbcli token-use --corpid <CORPID> 启用，或改用 xbbcli token-del --corpid <CORPID> 直接删除`
      : '本地没有任何公司配置';
    return createRow({
      status: 'error',
      message: `config.env 中没有处于激活状态（enable=true）的配置；${scope}`,
      companyCount: String(companies.length),
      hasActive: 'false',
      code: 'NO_ACTIVE_CONFIG',
      msg: scope,
    });
  }

  const target = companies[index];
  const remaining = companies.filter((item, itemIndex) => itemIndex !== index);
  let backupFile = '';

  try {
    if (fs.existsSync(CONFIG_FILE)) {
      fs.copyFileSync(CONFIG_FILE, BACKUP_FILE);
      backupFile = BACKUP_FILE;
    }
    writeCompanies(remaining);
  } catch (error) {
    const detail = String(error.message || error);
    return createRow({
      status: 'error',
      message: `删除激活配置失败：${detail}；config.env 未被改动`,
      corpid: trim(target.corpid),
      companyCount: String(companies.length),
      code: 'WRITE_FAILED',
      msg: detail,
    });
  }

  const parts = [];
  parts.push(`已登出 corpid=${trim(target.corpid)}（config.env 中该条配置已删除，剩余 ${remaining.length} 家${remaining.length ? '，均未启用' : '，本地已无配置'}）`);
  if (backupFile) {
    parts.push(`原配置已备份到 ${backupFile}`);
  }

  return createRow({
    status: 'ok',
    message: parts.join('；'),
    backupFile,
    corpid: trim(target.corpid),
    corpName: trim(target.corpName),
    userId: trim(target.userId),
    companyCount: String(remaining.length),
    hasActive: remaining.some((item) => item && item.enable === true) ? 'true' : 'false',
  });
}

cli({
  site: 'xbb',
  name: 'auth-logout',
  group: 'auth',
  description: '登出',
  strategy: Strategy.PUBLIC,
  access: 'write',
  browser: false,
  domain: 'proapi.xbongbong.com',
  args: [
    { name: 'debug', type: 'bool', default: false, help: '输出配置文件与备份路径（不打印 token）' },
  ],
  columns: ['status', 'message', 'configFile', 'backupFile', 'corpid', 'corpName', 'userId', 'companyCount', 'hasActive', 'code', 'msg'],
  func: authLogout,
});
