import { Client } from '@notionhq/client';
import type { ContextProvider, ProviderResult } from '../../../core/contracts/provider.js';
import type { Task } from '../../../core/domain/task.js';
import { ProviderError } from '../../../core/errors/index.js';
import { getCached, setCache } from '../../../infrastructure/cache/index.js';
import { createChildLogger } from '../../../infrastructure/logging/index.js';

const CACHE_KEY = 'notion_tasks';

export interface NotionProviderConfig {
  enabled: boolean;
  databaseId: string;
  timeoutMs: number;
  cacheTtlMs: number;
}

export class NotionProvider implements ContextProvider<Task[]> {
  readonly id = 'notion';
  readonly name = 'Notion Tasks';
  private client: Client;
  private log = createChildLogger('notion-provider');

  constructor(private config: NotionProviderConfig) {
    const apiKey = process.env['NOTION_API_KEY'];
    if (!apiKey) {
      throw new ProviderError('notion', 'NOTION_API_KEY not set in environment');
    }
    this.client = new Client({ auth: apiKey });
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  async fetch(): Promise<ProviderResult<Task[]>> {
    const cached = await getCached<Task[]>(CACHE_KEY);
    if (cached) {
      this.log.debug('Returning cached tasks');
      return { data: cached, fromCache: true, fetchedAt: new Date(), warnings: [] };
    }

    try {
      const todayStr = new Date().toISOString().split('T')[0];

      const response = await this.client.databases.query({
        database_id: this.config.databaseId,
        filter: {
          or: [
            { property: 'Due', date: { equals: todayStr } },
            { property: 'Status', status: { does_not_equal: 'Done' } },
          ],
        },
        sorts: [{ property: 'Priority', direction: 'ascending' }],
      });

      const tasks: Task[] = response.results.map((page) => this.mapPageToTask(page));

      await setCache(CACHE_KEY, tasks, this.config.cacheTtlMs);
      this.log.info({ count: tasks.length }, 'Notion tasks fetched');

      return { data: tasks, fromCache: false, fetchedAt: new Date(), warnings: [] };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('notion', 'Failed to fetch Notion tasks', err);
    }
  }

  private mapPageToTask(page: Record<string, unknown>): Task {
    const props = (page as { properties: Record<string, unknown> }).properties ?? {};

    return {
      id: (page as { id: string }).id,
      source: 'notion',
      title: this.extractTitle(props),
      status: this.extractStatus(props),
      priority: this.extractPriority(props),
      dueAt: this.extractDate(props, 'Due'),
      tags: this.extractMultiSelect(props, 'Tags'),
      url: (page as { url?: string }).url,
    };
  }

  private extractTitle(props: Record<string, unknown>): string {
    const titleProp = props['Name'] ?? props['Title'] ?? props['name'] ?? props['title'];
    if (!titleProp || typeof titleProp !== 'object') return 'Untitled';
    const obj = titleProp as { title?: Array<{ plain_text?: string }> };
    return obj.title?.[0]?.plain_text ?? 'Untitled';
  }

  private extractStatus(props: Record<string, unknown>): Task['status'] {
    const statusProp = props['Status'] ?? props['status'];
    if (!statusProp || typeof statusProp !== 'object') return 'todo';
    const obj = statusProp as { status?: { name?: string } };
    const name = obj.status?.name?.toLowerCase() ?? '';
    if (name.includes('done') || name.includes('complete')) return 'done';
    if (name.includes('progress') || name.includes('doing')) return 'in_progress';
    if (name.includes('block')) return 'blocked';
    return 'todo';
  }

  private extractPriority(props: Record<string, unknown>): Task['priority'] {
    const pProp = props['Priority'] ?? props['priority'];
    if (!pProp || typeof pProp !== 'object') return undefined;
    const obj = pProp as { select?: { name?: string } };
    const name = obj.select?.name?.toLowerCase() ?? '';
    if (name.includes('urgent')) return 'urgent';
    if (name.includes('high')) return 'high';
    if (name.includes('medium')) return 'medium';
    if (name.includes('low')) return 'low';
    return undefined;
  }

  private extractDate(props: Record<string, unknown>, key: string): Date | undefined {
    const dateProp = props[key];
    if (!dateProp || typeof dateProp !== 'object') return undefined;
    const obj = dateProp as { date?: { start?: string } };
    return obj.date?.start ? new Date(obj.date.start) : undefined;
  }

  private extractMultiSelect(props: Record<string, unknown>, key: string): string[] {
    const msProp = props[key];
    if (!msProp || typeof msProp !== 'object') return [];
    const obj = msProp as { multi_select?: Array<{ name: string }> };
    return obj.multi_select?.map((s) => s.name) ?? [];
  }
}
