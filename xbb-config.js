import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CONFIG_DIR = path.join(os.homedir(), '.xbbcli');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.env');

// 与旧版每个命令内联的 readConfig 行为保持一致：返回 enable=true 的公司
function readFileConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    const companies = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.companies)
        ? parsed.companies
        : null;
    if (companies) {
      return companies.find((item) => item && item.enable) || {};
    }
    return parsed || {};
  } catch {
    return {};
  }
}

// 业务命令统一从 config.env 读取 enable=true 的公司；本分支不支持环境变量模式
export function readActiveConfig() {
  return readFileConfig();
}
