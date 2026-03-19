export interface Meeting {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  location?: string;
  url?: string;
  attendees?: string[];
  source: string;
}
