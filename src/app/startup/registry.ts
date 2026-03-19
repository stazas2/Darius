import { execSync } from 'node:child_process';
import path from 'node:path';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const REG_NAME = 'Darius';

function getExePath(): string {
  // In dev mode, use tsx runner; in production, use the built JS
  const nodeExe = process.execPath;
  const scriptPath = path.resolve(process.cwd(), 'src/cli.ts');
  const distPath = path.resolve(process.cwd(), 'dist/cli.js');

  // Check if dist exists (production build)
  try {
    const fs = require('node:fs');
    if (fs.existsSync(distPath)) {
      return `"${nodeExe}" "${distPath}" serve`;
    }
  } catch { /* ignore */ }

  // Dev mode: use npx tsx
  return `"${nodeExe}" --import tsx "${scriptPath}" serve`;
}

export function enableStartup(): void {
  const log = createChildLogger('startup');
  const command = getExePath();

  try {
    execSync(`reg add "${REG_KEY}" /v ${REG_NAME} /t REG_SZ /d "${command}" /f`, {
      stdio: 'pipe',
    });
    log.info({ command }, 'Startup registration enabled');
  } catch (err) {
    log.error({ err }, 'Failed to enable startup');
    throw err;
  }
}

export function disableStartup(): void {
  const log = createChildLogger('startup');

  try {
    execSync(`reg delete "${REG_KEY}" /v ${REG_NAME} /f`, { stdio: 'pipe' });
    log.info('Startup registration disabled');
  } catch (err) {
    // Key might not exist — that's fine
    log.warn({ err }, 'Failed to disable startup (may not be registered)');
  }
}

export function isStartupEnabled(): boolean {
  try {
    const result = execSync(`reg query "${REG_KEY}" /v ${REG_NAME}`, {
      stdio: 'pipe',
      encoding: 'utf-8',
    });
    return result.includes(REG_NAME);
  } catch {
    return false;
  }
}
