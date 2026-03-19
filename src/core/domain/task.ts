export interface Task {
  id: string;
  source: 'notion' | 'calendar' | 'local';
  title: string;
  status: 'todo' | 'in_progress' | 'done' | 'blocked';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  dueAt?: Date;
  tags: string[];
  url?: string;
}
