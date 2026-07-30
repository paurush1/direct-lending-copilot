create extension if not exists pgcrypto;

create schema if not exists platform;
create schema if not exists ingestion;
create schema if not exists core;
create schema if not exists catalogue;
create schema if not exists decisioning;
create schema if not exists lineage;
create schema if not exists audit;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists platform.workspaces (
  id uuid primary key default gen_random_uuid(),
  workspace_key text not null unique,
  name text not null,
  environment text not null default 'development',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  version integer not null default 1
);

create table if not exists platform.profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  auth_user_id uuid,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  version integer not null default 1
);

create table if not exists platform.workspace_memberships (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  profile_id uuid not null references platform.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'operator', 'viewer')),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique(workspace_id, profile_id)
);

create table if not exists platform.source_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  source_system text not null,
  connection_type text not null,
  status text not null default 'active',
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  version integer not null default 1,
  unique(workspace_id, source_system)
);

create table if not exists ingestion.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  source_connection_id uuid references platform.source_connections(id) on delete set null,
  source_system text not null,
  status text not null check (status in ('pending', 'successful', 'partial', 'failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  api_version text,
  interaction_id text,
  records_received integer not null default 0,
  records_processed integer not null default 0,
  records_failed integer not null default 0,
  processing_error text,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists ingestion.raw_source_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  source_connection_id uuid references platform.source_connections(id) on delete set null,
  ingestion_run_id uuid references ingestion.ingestion_runs(id) on delete set null,
  source_system text not null,
  source_entity_type text not null,
  source_record_id text not null,
  source_updated_at timestamptz,
  schema_version text,
  payload jsonb not null,
  payload_hash text not null,
  received_at timestamptz not null default now(),
  processing_status text not null default 'received',
  processing_error text,
  created_at timestamptz not null default now(),
  unique(workspace_id, source_system, source_entity_type, source_record_id, payload_hash)
);

create table if not exists ingestion.source_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  raw_source_record_id uuid references ingestion.raw_source_records(id) on delete set null,
  event_type text not null,
  source_system text not null,
  source_record_id text not null,
  occurred_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb,
  processing_status text not null default 'processed',
  processing_error text,
  created_at timestamptz not null default now(),
  unique(workspace_id, event_type, source_system, source_record_id)
);

create table if not exists ingestion.file_uploads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  uploaded_by uuid references platform.profiles(id) on delete set null,
  file_name text not null,
  file_type text not null,
  file_size_bytes integer,
  storage_path text,
  payload_hash text,
  uploaded_at timestamptz not null default now()
);

create table if not exists ingestion.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  file_upload_id uuid references ingestion.file_uploads(id) on delete set null,
  ingestion_run_id uuid references ingestion.ingestion_runs(id) on delete set null,
  source_type text not null,
  status text not null check (status in ('previewed', 'confirmed', 'failed')),
  row_count integer not null default 0,
  valid_row_count integer not null default 0,
  invalid_row_count integer not null default 0,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists ingestion.import_rows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  import_batch_id uuid not null references ingestion.import_batches(id) on delete cascade,
  raw_source_record_id uuid references ingestion.raw_source_records(id) on delete set null,
  row_number integer not null,
  payload jsonb not null,
  validation_status text not null check (validation_status in ('valid', 'invalid')),
  validation_errors text[] not null default '{}',
  canonical_application_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists ingestion.mapping_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  name text not null,
  source_type text not null,
  mapping jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table if not exists ingestion.data_quality_issues (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  import_row_id uuid references ingestion.import_rows(id) on delete cascade,
  canonical_entity_type text,
  canonical_entity_id uuid,
  issue_type text not null,
  severity text not null check (severity in ('info', 'warning', 'error')),
  message text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists core.parties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_type text not null check (party_type in ('person', 'organisation')),
  display_name text not null,
  external_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  version integer not null default 1
);

create table if not exists core.persons (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid not null references core.parties(id) on delete cascade,
  first_name text,
  last_name text,
  date_of_birth date,
  residency_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, party_id)
);

create table if not exists core.party_contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid not null references core.parties(id) on delete cascade,
  contact_type text not null,
  contact_value text not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists core.party_addresses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid not null references core.parties(id) on delete cascade,
  address_type text not null,
  line_1 text,
  suburb text,
  state text,
  postcode text,
  country_code text not null default 'AU',
  created_at timestamptz not null default now()
);

create table if not exists core.applications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_reference text not null,
  lifecycle_stage text not null,
  operational_status text not null,
  operating_queue text not null,
  primary_blocker text,
  owner_team text,
  days_in_status integer not null default 0,
  source_system text,
  source_record_id text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  version integer not null default 1,
  unique(workspace_id, application_reference)
);

create table if not exists core.application_parties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  party_id uuid not null references core.parties(id) on delete cascade,
  role text not null,
  created_at timestamptz not null default now(),
  unique(workspace_id, application_id, party_id, role)
);

create table if not exists core.loan_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  loan_purpose text not null,
  requested_amount numeric(14, 2) not null,
  estimated_property_value numeric(14, 2),
  estimated_lvr numeric(9, 4),
  repayment_type text,
  occupancy_type text,
  refinance_lender text,
  settlement_urgency text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, application_id)
);

create table if not exists core.employments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid references core.parties(id) on delete cascade,
  employment_type text,
  employer_name text,
  created_at timestamptz not null default now()
);

create table if not exists core.income_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid references core.parties(id) on delete cascade,
  income_type text not null,
  amount numeric(14, 2),
  frequency text,
  evidence_status text,
  created_at timestamptz not null default now()
);

create table if not exists core.assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid references core.parties(id) on delete cascade,
  asset_type text not null,
  estimated_value numeric(14, 2),
  created_at timestamptz not null default now()
);

create table if not exists core.liabilities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid references core.parties(id) on delete cascade,
  liability_type text not null,
  balance numeric(14, 2),
  repayment_amount numeric(14, 2),
  created_at timestamptz not null default now()
);

create table if not exists core.living_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  party_id uuid references core.parties(id) on delete cascade,
  category text not null,
  amount numeric(14, 2),
  frequency text,
  created_at timestamptz not null default now()
);

create table if not exists core.properties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  property_reference text,
  address_summary text,
  estimated_value numeric(14, 2),
  occupancy_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists core.application_securities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  property_id uuid not null references core.properties(id) on delete cascade,
  security_rank integer not null default 1,
  created_at timestamptz not null default now(),
  unique(workspace_id, application_id, property_id)
);

create table if not exists core.valuations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  property_id uuid not null references core.properties(id) on delete cascade,
  application_id uuid references core.applications(id) on delete cascade,
  valuation_status text not null,
  valuation_amount numeric(14, 2),
  provider text,
  ordered_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists core.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  document_type text not null,
  document_name text not null,
  status text not null,
  required boolean not null default true,
  blocker boolean not null default false,
  source_system text,
  source_record_id text,
  received_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists core.document_requirements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  document_type text not null,
  requirement_reason text,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists core.interactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  party_id uuid references core.parties(id) on delete set null,
  channel text,
  interaction_type text,
  summary text,
  unresolved_question text,
  promised_action text,
  occurred_at timestamptz not null,
  source_system text,
  source_record_id text,
  created_at timestamptz not null default now()
);

create table if not exists core.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  title text not null,
  status text not null default 'open',
  due_at timestamptz,
  owner_team text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists core.application_status_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  lifecycle_stage text not null,
  operational_status text not null,
  operating_queue text not null,
  changed_at timestamptz not null default now(),
  source_event_id uuid
);

create table if not exists catalogue.lenders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  lender_code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, lender_code)
);

create table if not exists catalogue.brands (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  lender_id uuid not null references catalogue.lenders(id) on delete cascade,
  brand_code text not null,
  name text not null,
  source_status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, lender_id, brand_code)
);

create table if not exists catalogue.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  lender_id uuid not null references catalogue.lenders(id) on delete cascade,
  brand_id uuid not null references catalogue.brands(id) on delete cascade,
  source_product_id text not null,
  name text not null,
  product_category text not null,
  description text,
  source_system text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, source_system, source_product_id)
);

create table if not exists catalogue.product_source_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_id uuid not null references catalogue.products(id) on delete cascade,
  source_system text not null,
  source_url text,
  source_label text not null,
  source_version text not null,
  payload_hash text,
  effective_from date not null,
  reviewed_at date not null,
  retrieved_at timestamptz not null default now(),
  raw_source_record_id uuid references ingestion.raw_source_records(id) on delete set null,
  is_current boolean not null default true
);

create table if not exists catalogue.product_variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_id uuid not null references catalogue.products(id) on delete cascade,
  variant_code text not null,
  name text not null,
  loan_purpose text,
  repayment_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, product_id, variant_code)
);

create table if not exists catalogue.product_rates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_variant_id uuid not null references catalogue.product_variants(id) on delete cascade,
  rate_type text not null,
  rate_value numeric(9, 6) not null,
  comparison_rate numeric(9, 6),
  discount_value numeric(9, 6),
  reference_rate numeric(9, 6),
  effective_from date not null,
  effective_to date,
  retrieved_at timestamptz not null,
  source_version_id uuid references catalogue.product_source_versions(id) on delete restrict,
  is_current boolean not null default true
);

create table if not exists catalogue.product_fees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_variant_id uuid not null references catalogue.product_variants(id) on delete cascade,
  fee_name text not null,
  amount numeric(14, 2),
  currency text not null default 'AUD',
  description text,
  source_version_id uuid references catalogue.product_source_versions(id) on delete restrict
);

create table if not exists catalogue.product_features (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_variant_id uuid not null references catalogue.product_variants(id) on delete cascade,
  feature_type text not null,
  feature_value jsonb not null default '{}'::jsonb,
  source_version_id uuid references catalogue.product_source_versions(id) on delete restrict
);

create table if not exists catalogue.product_limits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_variant_id uuid not null references catalogue.product_variants(id) on delete cascade,
  limit_type text not null,
  operator text not null,
  value numeric(14, 4),
  unit text,
  description text,
  source_version_id uuid references catalogue.product_source_versions(id) on delete restrict
);

create table if not exists catalogue.product_requirements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  product_id uuid not null references catalogue.products(id) on delete cascade,
  product_variant_id uuid references catalogue.product_variants(id) on delete cascade,
  requirement_category text not null,
  structured_operator text not null,
  structured_value jsonb not null,
  unit text,
  source_url text not null,
  source_version_id uuid not null references catalogue.product_source_versions(id) on delete restrict,
  effective_date date not null,
  reviewed_date date not null,
  rule_engine_usage text not null,
  public_guidance_disclaimer text not null,
  created_at timestamptz not null default now()
);

create table if not exists catalogue.application_product_selections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  product_id uuid not null references catalogue.products(id) on delete restrict,
  product_variant_id uuid not null references catalogue.product_variants(id) on delete restrict,
  product_rate_id uuid references catalogue.product_rates(id) on delete restrict,
  selected_at timestamptz not null default now(),
  selection_context text not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.rule_sets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  name text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.rule_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  rule_set_id uuid not null references decisioning.rule_sets(id) on delete cascade,
  version text not null,
  definition jsonb not null,
  effective_from timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.rule_evaluations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  rule_version_id uuid references decisioning.rule_versions(id) on delete set null,
  rule_id text not null,
  result text not null,
  evidence jsonb not null default '{}'::jsonb,
  rationale text,
  evaluated_at timestamptz not null default now()
);

create table if not exists decisioning.readiness_assessments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  readiness_score integer not null check (readiness_score between 0 and 100),
  readiness_label text not null,
  component_ledger jsonb not null,
  assessed_at timestamptz not null default now()
);

create table if not exists decisioning.friction_assessments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  friction_score integer not null check (friction_score between 0 and 100),
  friction_label text not null,
  component_ledger jsonb not null,
  assessed_at timestamptz not null default now()
);

create table if not exists decisioning.application_state_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  snapshot_type text not null,
  state jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.simulation_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  name text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.simulation_results (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  simulation_run_id uuid not null references decisioning.simulation_runs(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists decisioning.recommended_actions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  action_text text not null,
  priority text,
  status text not null default 'suggested',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists lineage.source_record_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  raw_source_record_id uuid references ingestion.raw_source_records(id) on delete cascade,
  source_system text not null,
  source_entity_type text not null,
  source_record_id text not null,
  canonical_entity_type text not null,
  canonical_entity_id uuid not null,
  linked_at timestamptz not null default now()
);

create table if not exists lineage.field_lineage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  canonical_entity_type text not null,
  canonical_entity_id uuid not null,
  canonical_field text not null,
  raw_source_record_id uuid references ingestion.raw_source_records(id) on delete cascade,
  source_json_path text,
  uploaded_column text,
  transformation_rule text not null,
  captured_at timestamptz not null default now(),
  transformed_at timestamptz not null default now()
);

create table if not exists audit.audit_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  actor_type text not null default 'system',
  action text not null,
  entity_type text,
  entity_id uuid,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace view core.application_current_view as
select
  a.workspace_id,
  a.id as application_id,
  a.application_reference,
  p.display_name as customer_name,
  a.lifecycle_stage,
  a.operational_status,
  a.operating_queue,
  a.primary_blocker,
  a.owner_team,
  a.days_in_status,
  lr.loan_purpose,
  lr.requested_amount,
  lr.estimated_property_value,
  lr.estimated_lvr,
  lr.repayment_type,
  lr.occupancy_type,
  v.valuation_status,
  coalesce(ra.readiness_score, 0) as readiness_score,
  coalesce(fa.friction_score, 0) as friction_score,
  a.updated_at
from core.applications a
left join core.application_parties ap on ap.application_id = a.id and ap.role = 'primary_applicant'
left join core.parties p on p.id = ap.party_id
left join core.loan_requests lr on lr.application_id = a.id
left join lateral (
  select valuation_status
  from core.valuations
  where application_id = a.id
  order by created_at desc
  limit 1
) v on true
left join lateral (
  select readiness_score
  from decisioning.readiness_assessments
  where application_id = a.id
  order by assessed_at desc
  limit 1
) ra on true
left join lateral (
  select friction_score
  from decisioning.friction_assessments
  where application_id = a.id
  order by assessed_at desc
  limit 1
) fa on true;

create or replace view core.dashboard_metrics_view as
select
  workspace_id,
  count(*)::integer as applications,
  count(*) filter (where operating_queue = 'Rescue now')::integer as rescue_now,
  count(*) filter (where operating_queue = 'Ready for lending review')::integer as ready_for_review,
  count(*) filter (where primary_blocker is not null)::integer as document_gaps
from core.application_current_view
group by workspace_id;

create index if not exists core_applications_workspace_queue_idx on core.applications(workspace_id, operating_queue);
create index if not exists core_documents_application_idx on core.documents(workspace_id, application_id);
create index if not exists ingestion_raw_records_lookup_idx on ingestion.raw_source_records(workspace_id, source_system, source_entity_type, source_record_id);
create index if not exists lineage_source_links_entity_idx on lineage.source_record_links(workspace_id, canonical_entity_type, canonical_entity_id);
create index if not exists catalogue_product_requirements_idx on catalogue.product_requirements(workspace_id, product_id, requirement_category);

alter table platform.workspaces enable row level security;
alter table platform.profiles enable row level security;
alter table platform.workspace_memberships enable row level security;
alter table platform.source_connections enable row level security;
alter table ingestion.ingestion_runs enable row level security;
alter table ingestion.raw_source_records enable row level security;
alter table ingestion.source_events enable row level security;
alter table ingestion.file_uploads enable row level security;
alter table ingestion.import_batches enable row level security;
alter table ingestion.import_rows enable row level security;
alter table ingestion.mapping_profiles enable row level security;
alter table ingestion.data_quality_issues enable row level security;
alter table core.parties enable row level security;
alter table core.persons enable row level security;
alter table core.party_contacts enable row level security;
alter table core.party_addresses enable row level security;
alter table core.applications enable row level security;
alter table core.application_parties enable row level security;
alter table core.loan_requests enable row level security;
alter table core.employments enable row level security;
alter table core.income_sources enable row level security;
alter table core.assets enable row level security;
alter table core.liabilities enable row level security;
alter table core.living_expenses enable row level security;
alter table core.properties enable row level security;
alter table core.application_securities enable row level security;
alter table core.valuations enable row level security;
alter table core.documents enable row level security;
alter table core.document_requirements enable row level security;
alter table core.interactions enable row level security;
alter table core.tasks enable row level security;
alter table core.application_status_history enable row level security;
alter table catalogue.lenders enable row level security;
alter table catalogue.brands enable row level security;
alter table catalogue.products enable row level security;
alter table catalogue.product_source_versions enable row level security;
alter table catalogue.product_variants enable row level security;
alter table catalogue.product_rates enable row level security;
alter table catalogue.product_fees enable row level security;
alter table catalogue.product_features enable row level security;
alter table catalogue.product_limits enable row level security;
alter table catalogue.product_requirements enable row level security;
alter table catalogue.application_product_selections enable row level security;
alter table decisioning.rule_sets enable row level security;
alter table decisioning.rule_versions enable row level security;
alter table decisioning.rule_evaluations enable row level security;
alter table decisioning.readiness_assessments enable row level security;
alter table decisioning.friction_assessments enable row level security;
alter table decisioning.application_state_snapshots enable row level security;
alter table decisioning.simulation_runs enable row level security;
alter table decisioning.simulation_results enable row level security;
alter table decisioning.recommended_actions enable row level security;
alter table lineage.source_record_links enable row level security;
alter table lineage.field_lineage enable row level security;
alter table audit.audit_events enable row level security;

do $$
declare
  demo_workspace_id uuid;
  cba_lender_id uuid;
  unloan_brand_id uuid;
  unloan_product_id uuid;
  unloan_variant_id uuid;
  unloan_source_version_id uuid;
  unloan_rate_id uuid;
  alex_core_application_id uuid;
begin
  insert into platform.workspaces (workspace_key, name, environment)
  values ('synthetic-demo', 'Direct Lending Copilot synthetic demonstration workspace', 'development')
  on conflict (workspace_key) do update set name = excluded.name, updated_at = now()
  returning id into demo_workspace_id;

  insert into platform.source_connections (workspace_id, source_system, connection_type, status, configuration)
  values
    (demo_workspace_id, 'SYNTHETIC_SEED', 'seed', 'active', '{"purpose":"idempotent demonstration seed"}'),
    (demo_workspace_id, 'UNLOAN_OFFICIAL_PRODUCT_SOURCE', 'published_source_review', 'active', '{"liveApiResponse":false}'),
    (demo_workspace_id, 'CBA_PUBLIC_PRODUCTS_API', 'cdr_public_products_api', 'active', '{"liveApiResponse":true}')
  on conflict (workspace_id, source_system) do update set status = excluded.status, updated_at = now();

  insert into catalogue.lenders (workspace_id, lender_code, name)
  values (demo_workspace_id, 'CBA', 'Commonwealth Bank of Australia')
  on conflict (workspace_id, lender_code) do update set name = excluded.name, updated_at = now()
  returning id into cba_lender_id;

  insert into catalogue.brands (workspace_id, lender_id, brand_code, name, source_status)
  values (demo_workspace_id, cba_lender_id, 'UNLOAN', 'Unloan', 'Official published product information — reviewed and versioned')
  on conflict (workspace_id, lender_id, brand_code) do update set name = excluded.name, source_status = excluded.source_status, updated_at = now()
  returning id into unloan_brand_id;

  insert into catalogue.products (workspace_id, lender_id, brand_id, source_product_id, name, product_category, description, source_system)
  values (
    demo_workspace_id,
    cba_lender_id,
    unloan_brand_id,
    'UNLOAN-OFFICIAL-VARIABLE-HOME-LOAN',
    'Unloan Variable Home Loan',
    'RESIDENTIAL_MORTGAGES',
    'Public product information sourced from official Unloan published pages, not a live API response.',
    'UNLOAN_OFFICIAL_PRODUCT_SOURCE'
  )
  on conflict (workspace_id, source_system, source_product_id) do update set description = excluded.description, updated_at = now()
  returning id into unloan_product_id;

  insert into catalogue.product_source_versions (
    workspace_id, product_id, source_system, source_url, source_label, source_version,
    payload_hash, effective_from, reviewed_at, retrieved_at, is_current
  )
  values (
    demo_workspace_id,
    unloan_product_id,
    'UNLOAN_OFFICIAL_PRODUCT_SOURCE',
    'https://www.unloan.com.au/home-loan',
    'Official published product information — reviewed and versioned',
    '2026-07-29-review',
    'seed-unloan-20260729',
    date '2026-07-29',
    date '2026-07-29',
    now(),
    true
  )
  on conflict do nothing;

  select id into unloan_source_version_id
  from catalogue.product_source_versions
  where workspace_id = demo_workspace_id and product_id = unloan_product_id and source_version = '2026-07-29-review'
  limit 1;

  insert into catalogue.product_variants (workspace_id, product_id, variant_code, name, loan_purpose, repayment_type)
  values (
    demo_workspace_id,
    unloan_product_id,
    'VARIABLE-OO-PI-LVR80',
    'Variable owner-occupied principal-and-interest up to 80% LVR',
    'OWNER_OCCUPIED',
    'PRINCIPAL_AND_INTEREST'
  )
  on conflict (workspace_id, product_id, variant_code) do update set name = excluded.name, updated_at = now()
  returning id into unloan_variant_id;

  insert into catalogue.product_rates (
    workspace_id, product_variant_id, rate_type, rate_value, comparison_rate, discount_value,
    effective_from, retrieved_at, source_version_id, is_current
  )
  values (
    demo_workspace_id,
    unloan_variant_id,
    'VARIABLE',
    0.0589,
    0.0580,
    0.0001,
    date '2026-07-29',
    now(),
    unloan_source_version_id,
    true
  )
  on conflict do nothing;

  select id into unloan_rate_id
  from catalogue.product_rates
  where workspace_id = demo_workspace_id and product_variant_id = unloan_variant_id and is_current
  order by retrieved_at desc
  limit 1;

  insert into catalogue.product_features (workspace_id, product_variant_id, feature_type, feature_value, source_version_id)
  values
    (demo_workspace_id, unloan_variant_id, 'REDRAW', '{"available":true,"feeFree":true}', unloan_source_version_id),
    (demo_workspace_id, unloan_variant_id, 'OFFSET', '{"available":false}', unloan_source_version_id),
    (demo_workspace_id, unloan_variant_id, 'ADDITIONAL_REPAYMENTS', '{"available":true}', unloan_source_version_id),
    (demo_workspace_id, unloan_variant_id, 'LOYALTY_DISCOUNT', '{"annualDiscount":0.0001,"maximumDiscount":0.0030}', unloan_source_version_id)
  on conflict do nothing;

  insert into catalogue.product_limits (workspace_id, product_variant_id, limit_type, operator, value, unit, description, source_version_id)
  values
    (demo_workspace_id, unloan_variant_id, 'minimum_loan_amount', '>=', 10000, 'AUD', 'Published minimum loan amount.', unloan_source_version_id),
    (demo_workspace_id, unloan_variant_id, 'maximum_loan_amount', '<=', 10000000, 'AUD', 'Published maximum loan amount.', unloan_source_version_id),
    (demo_workspace_id, unloan_variant_id, 'maximum_lvr', '<=', 0.80, 'ratio', 'Published maximum LVR.', unloan_source_version_id)
  on conflict do nothing;

  insert into catalogue.product_requirements (
    workspace_id, product_id, product_variant_id, requirement_category, structured_operator,
    structured_value, unit, source_url, source_version_id, effective_date, reviewed_date,
    rule_engine_usage, public_guidance_disclaimer
  )
  values
    (demo_workspace_id, unloan_product_id, unloan_variant_id, 'age', '>=', '18', 'years', 'https://www.unloan.com.au/eligibility', unloan_source_version_id, date '2026-07-29', date '2026-07-29', 'public_product_fit', 'Published guidance only; not internal Unloan credit policy and not an approval or decline.'),
    (demo_workspace_id, unloan_product_id, unloan_variant_id, 'residence_and_mobile', 'requires', '{"country":"AU","mobile":"AU"}', null, 'https://www.unloan.com.au/eligibility', unloan_source_version_id, date '2026-07-29', date '2026-07-29', 'public_product_fit', 'Published guidance only; not internal Unloan credit policy and not an approval or decline.'),
    (demo_workspace_id, unloan_product_id, unloan_variant_id, 'maximum_borrowers', '<=', '2', 'borrowers', 'https://www.unloan.com.au/eligibility', unloan_source_version_id, date '2026-07-29', date '2026-07-29', 'public_product_fit', 'Published guidance only; not internal Unloan credit policy and not an approval or decline.'),
    (demo_workspace_id, unloan_product_id, unloan_variant_id, 'maximum_lvr', '<=', '0.80', 'ratio', 'https://www.unloan.com.au/home-loan', unloan_source_version_id, date '2026-07-29', date '2026-07-29', 'public_product_fit', 'Published guidance only; not internal Unloan credit policy and not an approval or decline.'),
    (demo_workspace_id, unloan_product_id, unloan_variant_id, 'loan_amount', 'between', '{"minimum":10000,"maximum":10000000}', 'AUD', 'https://www.unloan.com.au/home-loan', unloan_source_version_id, date '2026-07-29', date '2026-07-29', 'public_product_fit', 'Published guidance only; not internal Unloan credit policy and not an approval or decline.')
  on conflict do nothing;

  if to_regclass('public.applications') is not null then
    insert into core.parties (workspace_id, party_type, display_name, external_reference)
    select demo_workspace_id, 'person', a.customer_name, a.id
    from public.applications a
    on conflict do nothing;

    insert into core.applications (
      workspace_id, application_reference, lifecycle_stage, operational_status,
      operating_queue, primary_blocker, owner_team, days_in_status, source_system, source_record_id, updated_at
    )
    select
      demo_workspace_id, a.id, a.lifecycle_stage, a.operational_status,
      a.operating_queue, a.primary_blocker, a.owner_team, coalesce(a.days_in_status, 0),
      'SYNTHETIC_SEED', a.id, a.updated_at
    from public.applications a
    on conflict (workspace_id, application_reference) do update
      set lifecycle_stage = excluded.lifecycle_stage,
          operational_status = excluded.operational_status,
          operating_queue = excluded.operating_queue,
          primary_blocker = excluded.primary_blocker,
          owner_team = excluded.owner_team,
          days_in_status = excluded.days_in_status,
          updated_at = excluded.updated_at;

    insert into core.application_parties (workspace_id, application_id, party_id, role)
    select demo_workspace_id, ca.id, cp.id, 'primary_applicant'
    from core.applications ca
    join public.applications pa on pa.id = ca.application_reference
    join core.parties cp on cp.workspace_id = demo_workspace_id and cp.external_reference = pa.id
    where ca.workspace_id = demo_workspace_id
    on conflict (workspace_id, application_id, party_id, role) do nothing;

    insert into core.loan_requests (
      workspace_id, application_id, loan_purpose, requested_amount, estimated_property_value,
      estimated_lvr, repayment_type, occupancy_type
    )
    select
      demo_workspace_id,
      ca.id,
      case when lower(coalesce(pa.primary_blocker, '')) like '%rental%' then 'Investment refinance' else 'Refinance' end,
      650000,
      900000,
      0.72,
      'Principal and interest',
      case when lower(coalesce(pa.primary_blocker, '')) like '%rental%' then 'Investment' else 'Owner occupied' end
    from core.applications ca
    join public.applications pa on pa.id = ca.application_reference
    where ca.workspace_id = demo_workspace_id
    on conflict (workspace_id, application_id) do update set loan_purpose = excluded.loan_purpose, requested_amount = excluded.requested_amount;

    insert into core.properties (workspace_id, property_reference, address_summary, estimated_value, occupancy_type)
    select demo_workspace_id, ca.application_reference || '-PROPERTY', 'Synthetic security property', 900000, lr.occupancy_type
    from core.applications ca
    join core.loan_requests lr on lr.application_id = ca.id
    where ca.workspace_id = demo_workspace_id
    on conflict do nothing;

    insert into core.application_securities (workspace_id, application_id, property_id)
    select demo_workspace_id, ca.id, p.id
    from core.applications ca
    join core.properties p on p.workspace_id = demo_workspace_id and p.property_reference = ca.application_reference || '-PROPERTY'
    where ca.workspace_id = demo_workspace_id
    on conflict (workspace_id, application_id, property_id) do nothing;

    insert into core.valuations (workspace_id, property_id, application_id, valuation_status, valuation_amount, provider, reviewed_at)
    select demo_workspace_id, p.id, ca.id, coalesce(pa.valuation_status, 'Not required'), 900000, 'Synthetic valuation provider', case when pa.valuation_status = 'Reviewed' then pa.updated_at else null end
    from core.applications ca
    join public.applications pa on pa.id = ca.application_reference
    join core.properties p on p.workspace_id = demo_workspace_id and p.property_reference = ca.application_reference || '-PROPERTY'
    where ca.workspace_id = demo_workspace_id
    on conflict do nothing;

    insert into core.documents (
      workspace_id, application_id, document_type, document_name, status, required, blocker,
      source_system, source_record_id, received_at, reviewed_at, updated_at
    )
    select
      demo_workspace_id, ca.id, d.document_type, d.document_name, d.status, d.required, d.blocker,
      d.source_system, d.source_record_id, d.received_at, d.reviewed_at, d.updated_at
    from public.documents d
    join core.applications ca on ca.workspace_id = demo_workspace_id and ca.application_reference = d.application_id
    on conflict do nothing;

    insert into core.interactions (
      workspace_id, application_id, channel, interaction_type, summary, unresolved_question,
      promised_action, occurred_at, source_system, source_record_id
    )
    select
      demo_workspace_id, ca.id, ci.channel, ci.interaction_type, ci.summary, ci.unresolved_question,
      ci.promised_action, ci.occurred_at, ci.source_system, ci.source_record_id
    from public.customer_interactions ci
    join core.applications ca on ca.workspace_id = demo_workspace_id and ca.application_reference = ci.application_id
    on conflict do nothing;

    insert into decisioning.readiness_assessments (workspace_id, application_id, readiness_score, readiness_label, component_ledger)
    select demo_workspace_id, ca.id, pa.readiness_score,
      case when pa.readiness_score >= 84 then 'Settlement prep ready' when pa.readiness_score >= 66 then 'Lending review ready' when pa.readiness_score >= 42 then 'Customer action required' else 'Not ready' end,
      jsonb_build_object('source', 'legacy_synthetic_seed')
    from public.applications pa
    join core.applications ca on ca.workspace_id = demo_workspace_id and ca.application_reference = pa.id
    on conflict do nothing;

    insert into decisioning.friction_assessments (workspace_id, application_id, friction_score, friction_label, component_ledger)
    select demo_workspace_id, ca.id, pa.friction_score,
      case when pa.friction_score >= 75 then 'At risk of abandonment' when pa.friction_score >= 55 then 'High friction' when pa.friction_score >= 30 then 'Moderate friction' else 'Low friction' end,
      jsonb_build_object('source', 'legacy_synthetic_seed')
    from public.applications pa
    join core.applications ca on ca.workspace_id = demo_workspace_id and ca.application_reference = pa.id
    on conflict do nothing;

    insert into catalogue.application_product_selections (workspace_id, application_id, product_id, product_variant_id, product_rate_id, selection_context)
    select demo_workspace_id, ca.id, unloan_product_id, unloan_variant_id, unloan_rate_id, 'public_product_fit_context'
    from core.applications ca
    where ca.workspace_id = demo_workspace_id and ca.application_reference = 'APP-INTEGRATION-DEMO-001'
    on conflict do nothing;

    insert into lineage.source_record_links (
      workspace_id, source_system, source_entity_type, source_record_id, canonical_entity_type, canonical_entity_id
    )
    select demo_workspace_id, 'SYNTHETIC_SEED', 'application', application_reference, 'core.applications', id
    from core.applications
    where workspace_id = demo_workspace_id
    on conflict do nothing;

    insert into audit.audit_events (workspace_id, action, entity_type, summary, metadata)
    values (demo_workspace_id, 'seed_foundation_data', 'workspace', 'Seeded normalized Supabase data foundation from synthetic demo records.', '{"idempotent":true}')
    on conflict do nothing;
  end if;
end;
$$;
