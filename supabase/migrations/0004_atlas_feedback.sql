-- BridgeIQ answer feedback: thumbs plus reason chips on chat answers and reports. Flagged rows
-- (verdict = 'down') feed the eval set. Written only by the server with the service key
-- (app/api/atlas/feedback/feedback-store.ts); the app keeps an in-process list if this table is
-- missing. Tenancy columns follow 0001: present, nullable, unenforced until auth lands.

create table if not exists atlas_feedback (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid,
  owner_id    uuid,
  run_id      text,                           -- atlas_research_runs.id when the answer was a report run
  kind        text not null check (kind in ('chat', 'report')),
  mode        text check (mode in ('market', 'company')),
  subject     text,
  verdict     text not null check (verdict in ('up', 'down')),
  reasons     jsonb not null default '[]',    -- ["wrong_number","weak_source","too_long","missed_section","other"]
  note        text,
  excerpt     text,                           -- opening of the answer, to find it again
  created_at  timestamptz not null default now()
);

create index if not exists atlas_feedback_created_idx on atlas_feedback (created_at desc);
create index if not exists atlas_feedback_flagged_idx on atlas_feedback (created_at desc) where verdict = 'down';

-- Server-only table: no anon/authenticated access until auth adds tenant policies.
alter table atlas_feedback enable row level security;
