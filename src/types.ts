export type StatusValue = "applied" | "interested" | "hidden";

export interface Post {
  id: string;
  text: string;
  author: string | null;
  url: string | null;
  firstSeen: number;
  isNew: boolean;
}

export interface StatusEntry {
  status?: StatusValue;
  notes?: string;
  updatedAt?: number;
}

export type StatusMap = Record<string, StatusEntry>;

export type FilterKey =
  | "all"
  | "new"
  | "unreviewed"
  | "interested"
  | "applied"
  | "hidden";

export type SortKey = "newest" | "oldest" | "author";

export interface Config {
  query: string;
  datePosted: "past-24h" | "past-week" | "past-month" | "";
  maxPosts: number;
  headless: boolean;
}
