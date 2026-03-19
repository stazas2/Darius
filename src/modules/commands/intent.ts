export type IntentType =
  | 'get_today_overview'
  | 'get_meetings'
  | 'get_tasks'
  | 'get_weather'
  | 'repeat_briefing'
  | 'run_profile'
  | 'open_app'
  | 'open_url'
  | 'stop'
  | 'help'
  | 'unknown';

export interface Intent {
  type: IntentType;
  confidence: number;
  entities: Record<string, string>;
  rawText: string;
}
