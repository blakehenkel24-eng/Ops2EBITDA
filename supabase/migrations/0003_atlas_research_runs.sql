-- BridgeIQ report runs: one row per durable research run (Vercel Workflow run id), so a user can
-- leave a report and come back to it. Written only by the server with the service key
-- (lib/atlas/research-run-store.ts); the app falls back to an in-process map if this table is
-- missing. Tenancy columns follow 0001: present, nullable, unenforced until auth lands.

create table if not exists atlas_research_runs (
  id           text primary key,              -- workflow run id ("wrun_...")
  org_id       uuid,
  owner_id     uuid,
  mode         text not null check (mode in ('market', 'company')),
  subject      text not null,
  deal_id      uuid,                          -- deals.id; no FK so a deleted deal never blocks a run write
  status       text not null default 'queued'
                 check (status in ('queued', 'running', 'done', 'failed', 'canceled')),
  plan         jsonb not null default '[]',   -- stage ids, in order
  stages       jsonb not null default '[]',   -- [{id,label,status,startedAt,endedAt}]
  counts       jsonb not null default '{}',   -- {sources,facts,gapsFilled,...}
  sources      jsonb not null default '[]',   -- cited sources (title,url,type,signal,rank,score)
  draft        text,                          -- memo so far (IC view, then each body group)
  draft_parts  jsonb not null default '[]',
  memo         text,                          -- final memo in canonical order
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists atlas_research_runs_created_idx on atlas_research_runs (created_at desc);
create index if not exists atlas_research_runs_status_idx on atlas_research_runs (status)
  where status in ('queued', 'running');

-- Server-only table: no anon/authenticated access until auth adds tenant policies.
alter table atlas_research_runs enable row level security;
