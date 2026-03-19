import ical from 'node-ical';
import type { ContextProvider, ProviderResult } from '../../../core/contracts/provider.js';
import type { Meeting } from '../../../core/domain/meeting.js';
import { ProviderError } from '../../../core/errors/index.js';
import { getCached, setCache } from '../../../infrastructure/cache/index.js';
import { createChildLogger } from '../../../infrastructure/logging/index.js';

const CACHE_KEY = 'calendar_meetings';

export interface CalendarProviderConfig {
  enabled: boolean;
  icsUrl: string;
  timeoutMs: number;
  cacheTtlMs: number;
}

export class CalendarProvider implements ContextProvider<Meeting[]> {
  readonly id = 'calendar';
  readonly name = 'Calendar (ICS)';
  private log = createChildLogger('calendar-provider');

  constructor(private config: CalendarProviderConfig) {}

  isEnabled(): boolean {
    return this.config.enabled;
  }

  async fetch(): Promise<ProviderResult<Meeting[]>> {
    const cached = await getCached<Meeting[]>(CACHE_KEY);
    if (cached) {
      this.log.debug('Returning cached meetings');
      return { data: cached, fromCache: true, fetchedAt: new Date(), warnings: [] };
    }

    try {
      const events = await ical.async.fromURL(this.config.icsUrl);

      const today = new Date();
      const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

      const meetings: Meeting[] = [];

      for (const [, event] of Object.entries(events)) {
        if (event.type !== 'VEVENT') continue;

        const start = event.start ? new Date(event.start as unknown as string) : null;
        const end = event.end ? new Date(event.end as unknown as string) : null;

        if (!start || start < startOfDay || start >= endOfDay) continue;

        meetings.push({
          id: String(event.uid ?? crypto.randomUUID()),
          title: event.summary ?? 'No title',
          startAt: start,
          endAt: end ?? new Date(start.getTime() + 60 * 60 * 1000),
          location: typeof event.location === 'string' ? event.location : undefined,
          url: typeof event.url === 'string' ? event.url : undefined,
          attendees: this.extractAttendees(event),
          source: 'ics',
        });
      }

      meetings.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

      await setCache(CACHE_KEY, meetings, this.config.cacheTtlMs);
      this.log.info({ count: meetings.length }, 'Calendar meetings fetched');

      return { data: meetings, fromCache: false, fetchedAt: new Date(), warnings: [] };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('calendar', 'Failed to fetch calendar', err);
    }
  }

  private extractAttendees(event: Record<string, unknown>): string[] {
    const attendees = event['attendee'];
    if (!attendees) return [];
    const list = Array.isArray(attendees) ? attendees : [attendees];
    return list
      .map((a) => {
        if (typeof a === 'string') return a.replace('mailto:', '');
        if (typeof a === 'object' && a !== null) {
          const obj = a as { params?: { CN?: string }; val?: string };
          return obj.params?.CN ?? obj.val?.replace('mailto:', '') ?? '';
        }
        return '';
      })
      .filter(Boolean);
  }
}
