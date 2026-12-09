// Shared by API routes and the browser; keep this module free of server-only imports.
export const PROJECT_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
export const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export const HISTORY_LIMIT = 200;
