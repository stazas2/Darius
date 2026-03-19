import os from 'node:os';
import dns from 'node:dns/promises';
import type { ContextProvider, ProviderResult } from '../../../core/contracts/provider.js';

export interface SystemInfo {
  currentTime: Date;
  dayOfWeek: string;
  dayOfWeekRu: string;
  hostname: string;
  username: string;
  isOnline: boolean;
}

const DAYS_RU = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function checkOnline(): Promise<boolean> {
  try {
    await dns.lookup('google.com');
    return true;
  } catch {
    return false;
  }
}

export class SystemProvider implements ContextProvider<SystemInfo> {
  readonly id = 'system';
  readonly name = 'System Info';

  isEnabled(): boolean {
    return true;
  }

  async fetch(): Promise<ProviderResult<SystemInfo>> {
    const now = new Date();
    const dow = now.getDay();

    return {
      data: {
        currentTime: now,
        dayOfWeek: DAYS_EN[dow],
        dayOfWeekRu: DAYS_RU[dow],
        hostname: os.hostname(),
        username: os.userInfo().username,
        isOnline: await checkOnline(),
      },
      fromCache: false,
      fetchedAt: now,
      warnings: [],
    };
  }
}
