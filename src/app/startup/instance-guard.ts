import fs from 'node:fs';
import path from 'node:path';
import { createChildLogger } from '../../infrastructure/logging/index.js';

const LOCK_FILE = 'darius.lock';

export class InstanceGuard {
  private lockPath: string;
  private log = createChildLogger('instance-guard');

  constructor(dataDir: string) {
    this.lockPath = path.join(dataDir, LOCK_FILE);
  }

  acquire(): boolean {
    if (fs.existsSync(this.lockPath)) {
      try {
        const pidStr = fs.readFileSync(this.lockPath, 'utf-8').trim();
        const pid = parseInt(pidStr, 10);

        if (this.isProcessRunning(pid)) {
          this.log.warn({ pid }, 'Another instance is already running');
          return false;
        }

        // Stale lock file — process is dead
        this.log.info({ pid }, 'Removing stale lock file');
        fs.unlinkSync(this.lockPath);
      } catch {
        // Corrupted lock file — remove it
        fs.unlinkSync(this.lockPath);
      }
    }

    const dir = path.dirname(this.lockPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(this.lockPath, String(process.pid));
    this.log.info({ pid: process.pid }, 'Lock acquired');
    return true;
  }

  release(): void {
    try {
      if (fs.existsSync(this.lockPath)) {
        fs.unlinkSync(this.lockPath);
        this.log.info('Lock released');
      }
    } catch (err) {
      this.log.warn({ err }, 'Failed to release lock');
    }
  }

  private isProcessRunning(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
}
