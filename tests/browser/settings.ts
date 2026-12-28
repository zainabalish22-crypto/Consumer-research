/**
 * Next.js also reads .env.local. A setting that is already there wins, also when it is empty, so
 * these are blanked and the browser tests never reach a real database, mailbox, file store or key.
 */
export const BLANK = ["DATABASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "BLOB_READ_WRITE_TOKEN", "MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MAIL_FROM", "VERCEL", "AGENT_FAKE"];

/** Settings that reach nothing outside: limits, addresses and switches. */
export const HARMLESS = ["AGENT_DAILY_PROJECTS", "AGENT_MAX_CALLS", "ASSISTANT_DAILY_LIMIT", "LABEL_MAX_ROWS", "LOCALAPPDATA", "NEXT_DIST_DIR", "NEXT_PUBLIC_SCENES_LIVE", "NODE_ENV", "SITE_URL"];
