export interface QuickAction {
  id: string;
  label: string;
  command: string;
}

export interface DailyBriefing {
  title: string;
  greeting: string;
  timeText: string;
  weatherText: string | null;
  tasksSummary: {
    total: number;
    urgent: number;
    topTasks: string[];
    notStarted: string[];
    inProgress: string[];
  };
  meetingsSummary: {
    total: number;
    nextMeeting: string | null;
  };
  yesterdaySummary: string | null;
  quickActions: QuickAction[];
  speechText: string;
  warnings: string[];
}
