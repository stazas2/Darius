import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const REG_NAME = 'Darius';

function ensureLauncher(): string {
  const launcherPath = path.resolve(process.cwd(), 'darius-start.bat');

  const nodeExe = process.execPath;
  const distPath = path.resolve(process.cwd(), 'dist/cli.js');
  const srcPath = path.resolve(process.cwd(), 'src/cli.ts');

  let command: string;
  if (fs.existsSync(distPath)) {
    command = `"${nodeExe}" "${distPath}" serve`;
  } else {
    command = `"${nodeExe}" --import tsx "${srcPath}" serve`;
  }

  const content = `@echo off\r\ncd /d "${process.cwd()}"\r\n${command}\r\n`;
  fs.writeFileSync(launcherPath, content);

  return launcherPath;
}

export function enableStartup(): void {
  const log = createChildLogger('startup');
  const launcherPath = ensureLauncher();

  try {
    // PowerShell to avoid nested quote issues with reg.exe
    execSync(
      `powershell -NoProfile -Command "New-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name '${REG_NAME}' -Value '${launcherPath}' -PropertyType String -Force"`,
      { stdio: 'pipe' },
    );
    log.info({ launcher: launcherPath }, 'Startup registration enabled');
  } catch (err) {
    log.error({ err }, 'Failed to enable startup');
    throw err;
  }
}

export function disableStartup(): void {
  const log = createChildLogger('startup');

  try {
    execSync(
      `powershell -NoProfile -Command "Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name '${REG_NAME}' -ErrorAction SilentlyContinue"`,
      { stdio: 'pipe' },
    );
    log.info('Startup registration disabled');
  } catch (err) {
    log.warn({ err }, 'Failed to disable startup (may not be registered)');
  }
}

export function isStartupEnabled(): boolean {
  try {
    const result = execSync(
      `powershell -NoProfile -Command "(Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name '${REG_NAME}' -ErrorAction SilentlyContinue).${REG_NAME}"`,
      { stdio: 'pipe', encoding: 'utf-8' },
    );
    return result.trim().length > 0;
  } catch {
    return false;
  }
}
