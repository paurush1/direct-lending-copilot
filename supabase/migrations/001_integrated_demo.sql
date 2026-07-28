create extension if not exists pgcrypto;

create table if not exists applications (
  id text primary key,
  customer_name text not null,
  lifecycle_stage text not null,
  operational_status text not null,
  readiness_score integer not null,
  friction_score integer not null,
  operating_queue text not null,
  primary_blocker text,
  owner_team text,
  days_in_status integer default 0,
  valuation_status text,
  updated_at timestamptz not null
);

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  application_id text references applications(id) on delete cascade,
  document_type text not null,
  document_name text not null,
  status text not null,
  required boolean not null,
  blocker boolean not null,
  source_system text,
  source_record_id text,
  received_at timestamptz,
  reviewed_at timestamptz,
  updated_at timestamptz not null
);

create table if not exists customer_interactions (
  id uuid primary key default gen_random_uuid(),
  application_id text references applications(id) on delete cascade,
  channel text,
  interaction_type text,
  summary text,
  unresolved_question text,
  promised_action text,
  occurred_at timestamptz not null,
  source_system text,
  source_record_id text
);

create table if not exists source_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  source_system text not null,
  source_record_id text not null,
  application_id text references applications(id) on delete cascade,
  event_timestamp timestamptz not null,
  payload jsonb not null,
  processing_status text not null,
  processing_error text,
  processed_at timestamptz,
  created_at timestamptz not null,
  unique(event_type, source_system, source_record_id)
);

create table if not exists policy_evaluations (
  id uuid primary key default gen_random_uuid(),
  application_id text references applications(id) on delete cascade,
  source_event_id uuid references source_events(id) on delete set null,
  rule_id text not null,
  rule_name text not null,
  result text not null,
  contribution_type text,
  contribution_value integer,
  rationale text,
  evaluated_at timestamptz not null
);

create table if not exists decision_traces (
  id uuid primary key default gen_random_uuid(),
  application_id text references applications(id) on delete cascade,
  source_event_id uuid references source_events(id) on delete set null,
  previous_state jsonb not null,
  new_state jsonb not null,
  rules_triggered jsonb not null,
  recommended_action text,
  created_at timestamptz not null
);

create table if not exists audit_events (
  id uuid primary key default gen_random_uuid(),
  application_id text references applications(id) on delete cascade,
  source_event_id uuid references source_events(id) on delete set null,
  event_type text not null,
  description text not null,
  metadata jsonb,
  created_at timestamptz not null
);

create index if not exists idx_documents_application_id on documents(application_id);
create index if not exists idx_customer_interactions_application_id on customer_interactions(application_id);
create index if not exists idx_source_events_application_id on source_events(application_id);
create index if not exists idx_source_events_status on source_events(processing_status);
create index if not exists idx_policy_evaluations_application_id on policy_evaluations(application_id);
create index if not exists idx_decision_traces_application_id on decision_traces(application_id);
create index if not exists idx_audit_events_application_id on audit_events(application_id);
