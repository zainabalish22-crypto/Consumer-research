import "server-only";

/**
 * The database. On the hosted site this is Neon Postgres (free tier), reached through
 * DATABASE_URL. On a developer's computer, when DATABASE_URL is not set, an embedded Postgres
 * (PGlite) keeps its data in the user's local application folder, so everything can be built
 * and tested with no account and no network. (Not in the project folder: a synced folder such
 * as OneDrive can damage a database that is being written.) Both speak the same SQL.
 */
type Row = Record<string, unknown>;
type Runner = (text: string, params: unknown[]) => Promise<Row[]>;

const g = globalThis as unknown as { __tessDb?: Promise<Runner> };

async function connect(): Promise<Runner> {
  const url = process.env.DATABASE_URL;
  let run: Runner;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    run = async (text, params) => (await sql.query(text, params)) as Row[];
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Add the Neon connection string in the Vercel project settings.");
    const { PGlite } = await import("@electric-sql/pglite");
    const { mkdirSync } = await import("node:fs");
    const { homedir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = join(process.env.LOCALAPPDATA || homedir(), "asdaa-lab-dev");
    mkdirSync(dir, { recursive: true });
    const db = new PGlite(join(dir, "pglite"));
    await db.waitReady;
    run = async (text, params) => (await db.query<Row>(text, params)).rows;
  }
  await migrate(run);
  return run;
}

/** Creates the tables on first use. Statements are safe to run again. */
async function migrate(run: Runner) {
  const statements = [
    `create table if not exists users (
      id text primary key,
      email text not null unique,
      name text not null default '',
      password_hash text not null,
      created_at timestamptz not null default now()
    )`,
    `create table if not exists sessions (
      token_hash text primary key,
      user_id text not null references users(id) on delete cascade,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    )`,
    `create index if not exists sessions_user on sessions(user_id)`,
    `create table if not exists login_attempts (
      email text not null,
      at timestamptz not null default now()
    )`,
    `create index if not exists login_attempts_email on login_attempts(email, at)`,
    // Studies belong to a researcher. "data" is the editable draft; each publish freezes a copy
    // in study_versions, which is what participants receive.
    `create table if not exists studies (
      id text primary key,
      owner_id text not null references users(id) on delete cascade,
      data jsonb not null,
      published_version int,
      published_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    `create index if not exists studies_owner on studies(owner_id, updated_at desc)`,
    // When the study's content (not its run settings) last changed, to show unpublished changes.
    `alter table studies add column if not exists content_updated_at timestamptz not null default now()`,
    // The open editor (a random id per opened page) that saved last, so its own saves never count
    // as someone else's change.
    `alter table studies add column if not exists saved_by text`,
    `create table if not exists study_versions (
      study_id text not null references studies(id) on delete cascade,
      version int not null,
      data jsonb not null,
      published_at timestamptz not null default now(),
      primary key (study_id, version)
    )`,
    // One row per participant attempt. The token lets only that participant's browser save to it.
    `create table if not exists sessions_run (
      id text primary key,
      study_id text not null references studies(id) on delete cascade,
      version int not null,
      test boolean not null default false,
      status text not null,
      device_key text,
      panel_id text,
      token_hash text not null,
      data jsonb not null,
      started_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    `create index if not exists sessions_run_study on sessions_run(study_id, started_at)`,
    `create index if not exists sessions_run_device on sessions_run(study_id, device_key)`,
    `create index if not exists sessions_run_panel on sessions_run(study_id, panel_id)`,
    // Uploaded images and videos, so they can be removed when an account is deleted.
    `create table if not exists media (
      id text primary key,
      owner_id text not null references users(id) on delete cascade,
      url text not null,
      pathname text not null,
      size bigint not null default 0,
      content_type text not null default '',
      created_at timestamptz not null default now()
    )`,
    // Assistant requests paid by the host's key, counted per researcher per day for the limit.
    `create table if not exists assistant_usage (
      user_id text not null references users(id) on delete cascade,
      day date not null,
      requests int not null default 0,
      input_tokens bigint not null default 0,
      output_tokens bigint not null default 0,
      primary key (user_id, day)
    )`,
    // Coding a study's open-ended answers: the setup and the second coder's private link.
    `create table if not exists coding (
      study_id text primary key references studies(id) on delete cascade,
      data jsonb not null,
      link_token text unique,
      link_active boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    // One label per answer and coder: 1 the researcher, 2 the second coder, 0 the final label.
    `create table if not exists coding_labels (
      study_id text not null references studies(id) on delete cascade,
      coder smallint not null,
      unit text not null,
      label text not null,
      at timestamptz not null default now(),
      primary key (study_id, coder, unit)
    )`,
    // Email: when the address was confirmed (null until then).
    `alter table users add column if not exists email_confirmed_at timestamptz`,
    // Single-use links sent by email: confirming the address and resetting the password.
    `create table if not exists email_tokens (
      token_hash text primary key,
      user_id text not null references users(id) on delete cascade,
      kind text not null,
      email text not null,
      expires_at timestamptz not null,
      used_at timestamptz,
      created_at timestamptz not null default now()
    )`,
    `create index if not exists email_tokens_user on email_tokens(user_id, kind, created_at)`,
    // Studies shared with other researchers: "viewer" or "editor". The owner stays in studies.
    `create table if not exists study_members (
      study_id text not null references studies(id) on delete cascade,
      user_id text not null references users(id) on delete cascade,
      role text not null,
      added_at timestamptz not null default now(),
      primary key (study_id, user_id)
    )`,
    `create index if not exists study_members_user on study_members(user_id)`,
    // Invitations to people without an account yet (or not yet accepted).
    `create table if not exists study_invites (
      id text primary key,
      study_id text not null references studies(id) on delete cascade,
      email text not null,
      role text not null,
      token_hash text not null unique,
      emailed boolean not null default false,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null,
      unique (study_id, email)
    )`,
    `create index if not exists study_invites_email on study_invites(email)`,
    // Research Agent projects: the plan, the steps shown to the researcher, and the build conversation.
    `create table if not exists agent_projects (
      id text primary key,
      owner_id text not null references users(id) on delete cascade,
      study_id text references studies(id) on delete set null,
      title text not null default '',
      request text not null,
      status text not null,
      plan jsonb,
      result jsonb,
      steps jsonb not null default '[]',
      messages jsonb not null default '[]',
      pending text,
      own_key boolean not null default false,
      calls int not null default 0,
      input_tokens bigint not null default 0,
      output_tokens bigint not null default 0,
      busy_until timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    `create index if not exists agent_projects_owner on agent_projects(owner_id, updated_at)`,
    // The latest pilot with simulated participants, and, only while it runs, the copy of the draft it uses.
    `alter table agent_projects add column if not exists pilot jsonb`,
    `alter table agent_projects add column if not exists pilot_work jsonb`,
    // Sentiment labelling runs with Claude: how many answers each run may label, and has labelled.
    `create table if not exists label_runs (
      id text primary key,
      user_id text not null references users(id) on delete cascade,
      allowed int not null,
      used int not null default 0,
      own_key boolean not null default false,
      input_tokens bigint not null default 0,
      output_tokens bigint not null default 0,
      created_at timestamptz not null default now()
    )`,
    // New agent projects started on the host's key, per researcher per day, for the daily cap.
    `create table if not exists agent_usage (
      user_id text not null references users(id) on delete cascade,
      day date not null,
      projects int not null default 0,
      primary key (user_id, day)
    )`,
  ];
  for (const s of statements) await run(s, []);
}

/**
 * Tagged query: values are always sent as parameters, never joined into the SQL text.
 *   const rows = await sql`select * from users where email = ${email}`;
 */
export async function sql<T extends Row = Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
  // A failed connection is forgotten, so the next request tries again.
  g.__tessDb ??= connect().catch((e) => {
    g.__tessDb = undefined;
    throw e;
  });
  const run = await g.__tessDb;
  const text = strings.reduce((acc, part, i) => acc + part + (i < values.length ? `$${i + 1}` : ""), "");
  return (await run(text, values)) as T[];
}
