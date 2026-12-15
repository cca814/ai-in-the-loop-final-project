// Shared by API routes and the browser; keep this module free of server-only imports.
export const PROJECT_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
export const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export const HISTORY_LIMIT = 200;

// Keeps the newest `limit` items of a list sorted oldest first, still oldest first.
// The States route reads one extra State to detect truncation; this drops the
// oldest, so the latest State is always kept.
export function keepNewest<T>(oldestFirst: T[], limit: number = HISTORY_LIMIT): T[] {
  return oldestFirst.slice(Math.max(0, oldestFirst.length - limit));
}
