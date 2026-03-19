import { Client } from '@notionhq/client';
import type { ContextProvider, ProviderResult } from '../../../core/contracts/provider.js';
import type { Task } from '../../../core/domain/task.js';
import { ProviderError } from '../../../core/errors/index.js';
import { getCached, setCache } from '../../../infrastructure/cache/index.js';
import { createChildLogger } from '../../../infrastructure/logging/index.js';

const CACHE_KEY = 'notion_tasks';

export interface NotionFieldMapping {
  title?: string;
  status?: string;
  priority?: string;
  due?: string;
  tags?: string;
}

export interface NotionProviderConfig {
  enabled: boolean;
  databaseId: string;
  timeoutMs: number;
  cacheTtlMs: number;
  fieldMapping?: NotionFieldMapping;
}

// Common field name patterns for auto-detection
const TITLE_PATTERNS = ['name', 'title', 'task', 'название', 'задача', 'имя'];
const STATUS_PATTERNS = ['status', 'статус', 'state', 'состояние'];
const PRIORITY_PATTERNS = ['priority', 'приоритет', 'importance', 'важность'];
const DUE_PATTERNS = ['due', 'date', 'deadline', 'дата', 'срок', 'дедлайн'];
const TAGS_PATTERNS = ['tags', 'tag', 'labels', 'label', 'теги', 'метки', 'категория'];

export class NotionProvider implements ContextProvider<Task[]> {
  readonly id = 'notion';
  readonly name = 'Notion Tasks';
  private client: Client;
  private log = createChildLogger('notion-provider');
  private resolvedMapping: Required<NotionFieldMapping> | null = null;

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
      // Resolve field mapping (auto-detect if not configured)
      const mapping = await this.resolveFieldMapping();
      const warnings: string[] = [];

      // Build filter dynamically based on resolved fields
      const filters: Array<Record<string, unknown>> = [];
      const todayStr = new Date().toISOString().split('T')[0];

      if (mapping.due) {
        filters.push({ property: mapping.due, date: { equals: todayStr } });
      }
      if (mapping.status) {
        filters.push({ property: mapping.status, status: { does_not_equal: 'Done' } });
      }

      const sorts: Array<Record<string, string>> = [];
      if (mapping.priority) {
        sorts.push({ property: mapping.priority, direction: 'ascending' });
      }

      const queryParams: Record<string, unknown> = {
        database_id: this.config.databaseId,
      };
      if (filters.length > 0) {
        queryParams['filter'] = filters.length === 1 ? filters[0] : { or: filters };
      }
      if (sorts.length > 0) {
        queryParams['sorts'] = sorts;
      }

      const response = await this.client.databases.query(queryParams as Parameters<typeof this.client.databases.query>[0]);
      const tasks: Task[] = response.results.map((page) => this.mapPageToTask(page, mapping));

      await setCache(CACHE_KEY, tasks, this.config.cacheTtlMs);
      this.log.info({ count: tasks.length, mapping }, 'Notion tasks fetched');

      return { data: tasks, fromCache: false, fetchedAt: new Date(), warnings };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('notion', 'Failed to fetch Notion tasks', err);
    }
  }

  /** Discover database schema — returns all properties with types */
  async discoverSchema(): Promise<Array<{ name: string; type: string }>> {
    const db = await this.client.databases.retrieve({ database_id: this.config.databaseId });
    const props = (db as { properties: Record<string, { type: string }> }).properties;

    return Object.entries(props).map(([name, prop]) => ({
      name,
      type: prop.type,
    }));
  }

  /** Resolve field mapping: use explicit config, or auto-detect from DB schema */
  private async resolveFieldMapping(): Promise<Required<NotionFieldMapping>> {
    if (this.resolvedMapping) return this.resolvedMapping;

    const explicit = this.config.fieldMapping ?? {};

    // If all fields are explicitly set, use them
    if (explicit.title && explicit.status && explicit.priority && explicit.due && explicit.tags) {
      this.resolvedMapping = explicit as Required<NotionFieldMapping>;
      return this.resolvedMapping;
    }

    // Auto-detect missing fields from DB schema
    try {
      const schema = await this.discoverSchema();
      this.log.info({ fields: schema.map((s) => `${s.name} (${s.type})`) }, 'Discovered Notion schema');

      const detect = (patterns: string[], expectedTypes: string[]): string => {
        for (const prop of schema) {
          if (!expectedTypes.includes(prop.type)) continue;
          const nameLower = prop.name.toLowerCase();
          for (const pattern of patterns) {
            if (nameLower.includes(pattern)) return prop.name;
          }
        }
        return '';
      };

      this.resolvedMapping = {
        title: explicit.title || detect(TITLE_PATTERNS, ['title']) || '',
        status: explicit.status || detect(STATUS_PATTERNS, ['status', 'select']) || '',
        priority: explicit.priority || detect(PRIORITY_PATTERNS, ['select', 'number']) || '',
        due: explicit.due || detect(DUE_PATTERNS, ['date']) || '',
        tags: explicit.tags || detect(TAGS_PATTERNS, ['multi_select']) || '',
      };

      this.log.info({ resolvedMapping: this.resolvedMapping }, 'Field mapping resolved');
    } catch (err) {
      this.log.warn({ err: err instanceof Error ? err.message : err }, 'Schema auto-detect failed, using defaults');
      this.resolvedMapping = {
        title: explicit.title || 'Name',
        status: explicit.status || 'Status',
        priority: explicit.priority || 'Priority',
        due: explicit.due || 'Due',
        tags: explicit.tags || 'Tags',
      };
    }

    return this.resolvedMapping;
  }

  private mapPageToTask(page: Record<string, unknown>, mapping: Required<NotionFieldMapping>): Task {
    const props = (page as { properties: Record<string, unknown> }).properties ?? {};

    return {
      id: (page as { id: string }).id,
      source: 'notion',
      title: mapping.title ? this.extractTitle(props, mapping.title) : 'Untitled',
      status: mapping.status ? this.extractStatus(props, mapping.status) : 'todo',
      priority: mapping.priority ? this.extractPriority(props, mapping.priority) : undefined,
      dueAt: mapping.due ? this.extractDate(props, mapping.due) : undefined,
      tags: mapping.tags ? this.extractMultiSelect(props, mapping.tags) : [],
      url: (page as { url?: string }).url,
    };
  }

  private extractTitle(props: Record<string, unknown>, key: string): string {
    const titleProp = props[key];
    if (!titleProp || typeof titleProp !== 'object') return 'Untitled';
    const obj = titleProp as { title?: Array<{ plain_text?: string }>; rich_text?: Array<{ plain_text?: string }> };
    return obj.title?.[0]?.plain_text ?? obj.rich_text?.[0]?.plain_text ?? 'Untitled';
  }

  private extractStatus(props: Record<string, unknown>, key: string): Task['status'] {
    const statusProp = props[key];
    if (!statusProp || typeof statusProp !== 'object') return 'todo';
    const obj = statusProp as { status?: { name?: string }; select?: { name?: string } };
    const name = (obj.status?.name ?? obj.select?.name ?? '').toLowerCase();
    if (name.includes('done') || name.includes('complete') || name.includes('готов')) return 'done';
    if (name.includes('progress') || name.includes('doing') || name.includes('работ')) return 'in_progress';
    if (name.includes('block') || name.includes('блок')) return 'blocked';
    return 'todo';
  }

  private extractPriority(props: Record<string, unknown>, key: string): Task['priority'] {
    const pProp = props[key];
    if (!pProp || typeof pProp !== 'object') return undefined;
    const obj = pProp as { select?: { name?: string }; number?: number };
    if (obj.number !== undefined) {
      if (obj.number >= 4) return 'urgent';
      if (obj.number >= 3) return 'high';
      if (obj.number >= 2) return 'medium';
      return 'low';
    }
    const name = (obj.select?.name ?? '').toLowerCase();
    if (name.includes('urgent') || name.includes('сроч')) return 'urgent';
    if (name.includes('high') || name.includes('высок')) return 'high';
    if (name.includes('medium') || name.includes('средн')) return 'medium';
    if (name.includes('low') || name.includes('низк')) return 'low';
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
