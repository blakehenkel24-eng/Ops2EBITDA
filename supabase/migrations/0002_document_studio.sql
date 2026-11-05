-- Document Studio private knowledge foundation.
-- All records are tenant-bound and attributable. Binary document content belongs
-- in a private Storage bucket; these tables contain metadata and extracted data.

create or replace function document_studio_jwt_org_id() returns uuid
language sql stable as $$
  select nullif(auth.jwt() ->> 'org_id', '')::uuid
$$;

create or replace function document_studio_jwt_user_id() returns uuid
language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create table document_studio_collections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  name text not null,
  visibility text not null default 'team' check (visibility in ('private', 'team')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id)
);

create table document_studio_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  collection_id uuid not null,
  filename text not null,
  media_type text not null,
  byte_size bigint not null check (byte_size >= 0),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  storage_path text not null,
  document_type text,
  counterparty text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'failed', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, storage_path),
  foreign key (collection_id, org_id) references document_studio_collections(id, org_id) on delete cascade
);

create table document_studio_document_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  document_id uuid not null,
  version_kind text not null check (version_kind in ('inbound', 'redline', 'executed', 'playbook', 'other')),
  version_number integer not null check (version_number > 0),
  storage_path text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  revision_author text,
  revision_date timestamptz,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  unique (document_id, version_number),
  foreign key (document_id, org_id) references document_studio_documents(id, org_id) on delete cascade
);

create table document_studio_clauses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  version_id uuid not null,
  clause_type text not null,
  source_part text not null,
  paragraph_index integer not null check (paragraph_index >= 0),
  source_text text not null,
  source_text_hash text not null check (source_text_hash ~ '^[a-f0-9]{64}$'),
  extraction_confidence numeric(5,4) check (extraction_confidence between 0 and 1),
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (version_id, org_id) references document_studio_document_versions(id, org_id) on delete cascade
);

create table document_studio_frameworks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'superseded')),
  version integer not null check (version > 0),
  derived_from_corpus boolean not null default false,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, org_id),
  unique (org_id, name, version)
);

create table document_studio_framework_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  framework_id uuid not null,
  clause_type text not null,
  action text not null check (action in ('redline', 'comment', 'accept', 'escalate')),
  preferred_text text,
  rationale text not null,
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (framework_id, org_id) references document_studio_frameworks(id, org_id) on delete cascade
);

create table document_studio_rule_evidence (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  rule_id uuid not null,
  clause_id uuid not null,
  evidence_kind text not null check (evidence_kind in ('unchanged', 'inserted', 'deleted', 'comment', 'final_position', 'playbook')),
  exact_quote text not null,
  weight numeric(6,5) not null check (weight between 0 and 1),
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (rule_id, org_id) references document_studio_framework_rules(id, org_id) on delete cascade,
  foreign key (clause_id, org_id) references document_studio_clauses(id, org_id) on delete cascade
);

create table document_studio_jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  job_type text not null check (job_type in ('ingest', 'analyze_corpus', 'build_framework', 'redline', 'chat')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  input_document_id uuid,
  framework_id uuid,
  error_code text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  unique (id, org_id),
  foreign key (input_document_id, org_id) references document_studio_documents(id, org_id) on delete restrict,
  foreign key (framework_id, org_id) references document_studio_frameworks(id, org_id) on delete restrict
);

create table document_studio_artifacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  job_id uuid not null,
  artifact_type text not null check (artifact_type in ('redlined_docx', 'review_summary', 'framework_export')),
  storage_path text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  byte_size bigint not null check (byte_size >= 0),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (job_id, org_id) references document_studio_jobs(id, org_id) on delete cascade
);

create table document_studio_audit_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  owner_id uuid not null,
  actor_id uuid not null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid,
  -- Metadata must contain identifiers/status only. Never document text, prompts,
  -- extracted clauses, comments, redline content, or signed URLs.
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  check (actor_id = owner_id),
  check (not (metadata ?| array['document_text', 'prompt', 'source_text', 'comment', 'redline_text', 'signed_url']))
);

create index document_studio_documents_collection_idx on document_studio_documents(org_id, collection_id);
create index document_studio_versions_document_idx on document_studio_document_versions(org_id, document_id);
create index document_studio_clauses_version_type_idx on document_studio_clauses(org_id, version_id, clause_type);
create index document_studio_rules_framework_idx on document_studio_framework_rules(org_id, framework_id);
create index document_studio_evidence_rule_idx on document_studio_rule_evidence(org_id, rule_id);
create index document_studio_jobs_status_idx on document_studio_jobs(org_id, status, created_at);
create index document_studio_audit_entity_idx on document_studio_audit_events(org_id, entity_type, entity_id, created_at);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'document_studio_collections', 'document_studio_documents',
    'document_studio_document_versions', 'document_studio_clauses',
    'document_studio_frameworks', 'document_studio_framework_rules',
    'document_studio_rule_evidence', 'document_studio_jobs',
    'document_studio_artifacts', 'document_studio_audit_events'
  ] loop
    execute format('alter table %I enable row level security', table_name);
    -- Owner-only until collection-aware team grants are implemented. An org-wide
    -- claim must never expose collections marked private or their child rows.
    execute format(
      'create policy tenant_select on %I for select using (org_id = document_studio_jwt_org_id() and owner_id = document_studio_jwt_user_id())',
      table_name
    );
    execute format(
      'create policy tenant_insert on %I for insert with check (org_id = document_studio_jwt_org_id() and owner_id = document_studio_jwt_user_id())',
      table_name
    );
    execute format(
      'create policy tenant_update on %I for update using (org_id = document_studio_jwt_org_id() and owner_id = document_studio_jwt_user_id()) with check (org_id = document_studio_jwt_org_id() and owner_id = document_studio_jwt_user_id())',
      table_name
    );
    execute format(
      'create policy tenant_delete on %I for delete using (org_id = document_studio_jwt_org_id() and owner_id = document_studio_jwt_user_id())',
      table_name
    );
  end loop;
end $$;

-- Storage bucket setup and storage.objects policies remain deployment-owned.
-- Do not expose a document bucket until private bucket + matching JWT org policy exists.
