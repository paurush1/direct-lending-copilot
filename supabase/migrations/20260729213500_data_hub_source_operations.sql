create table if not exists ingestion.synthetic_datasets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  dataset_id text not null,
  name text not null,
  scenario text not null,
  seed text not null,
  target_size integer not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique(workspace_id, dataset_id)
);

create table if not exists ingestion.synthetic_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  synthetic_dataset_id uuid not null references ingestion.synthetic_datasets(id) on delete cascade,
  batch_id text not null,
  name text not null,
  scenario text not null,
  seed text not null,
  target_size integer not null,
  generation_mode text not null,
  active_application_count integer not null default 0,
  status text not null default 'active',
  ingestion_run_id uuid references ingestion.ingestion_runs(id) on delete set null,
  source_connection_id uuid references platform.source_connections(id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique(workspace_id, batch_id)
);

alter table ingestion.synthetic_datasets enable row level security;
alter table ingestion.synthetic_batches enable row level security;

alter table ingestion.raw_source_records
  add column if not exists synthetic_dataset_id uuid references ingestion.synthetic_datasets(id) on delete set null,
  add column if not exists synthetic_batch_id uuid references ingestion.synthetic_batches(id) on delete set null,
  add column if not exists data_environment text not null default 'synthetic';

alter table core.applications
  add column if not exists synthetic_dataset_id uuid references ingestion.synthetic_datasets(id) on delete set null,
  add column if not exists synthetic_batch_id uuid references ingestion.synthetic_batches(id) on delete set null,
  add column if not exists data_environment text not null default 'synthetic';

alter table core.interactions
  add column if not exists direction text,
  add column if not exists sentiment text,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists archived_at timestamptz;

alter table core.documents
  add column if not exists rejection_reason text;

create table if not exists ingestion.normalized_record_change_queue (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references platform.workspaces(id) on delete cascade,
  application_id uuid not null references core.applications(id) on delete cascade,
  canonical_entity_type text not null,
  canonical_entity_id uuid not null,
  change_type text not null,
  source_label text not null default 'Database administration',
  processing_status text not null default 'pending',
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table ingestion.normalized_record_change_queue enable row level security;

create or replace function ingestion.enqueue_application_database_change()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    insert into ingestion.normalized_record_change_queue (
      workspace_id, application_id, canonical_entity_type, canonical_entity_id, change_type, source_label
    )
    values (
      new.workspace_id, new.id, 'core.applications', new.id, 'updated', 'Database administration'
    );

    insert into audit.audit_events (
      workspace_id, actor_type, action, entity_type, entity_id, summary, metadata
    )
    values (
      new.workspace_id,
      'system',
      'database_administration_change_detected',
      'core.applications',
      new.id,
      'Direct database application update detected for reconciliation.',
      jsonb_build_object('source', 'Database administration')
    );
  end if;

  return new;
end;
$$;

drop trigger if exists core_applications_database_change_queue on core.applications;
create trigger core_applications_database_change_queue
after update on core.applications
for each row
when (old is distinct from new)
execute function ingestion.enqueue_application_database_change();

drop view if exists public.foundation_application_current_view;
drop view if exists public.foundation_dashboard_metrics_view;
drop view if exists core.dashboard_metrics_view;
drop view if exists core.application_current_view;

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
  a.source_system,
  a.source_record_id,
  a.data_environment,
  a.synthetic_dataset_id,
  a.synthetic_batch_id,
  count(distinct i.id)::integer as contact_count,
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
left join core.interactions i on i.application_id = a.id and i.archived_at is null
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
) fa on true
where a.archived_at is null
group by
  a.workspace_id,
  a.id,
  p.display_name,
  lr.loan_purpose,
  lr.requested_amount,
  lr.estimated_property_value,
  lr.estimated_lvr,
  lr.repayment_type,
  lr.occupancy_type,
  v.valuation_status,
  ra.readiness_score,
  fa.friction_score;

create or replace view core.dashboard_metrics_view as
select
  workspace_id,
  count(*)::integer as applications,
  count(*) filter (where operating_queue = 'Rescue now')::integer as rescue_now,
  count(*) filter (where operating_queue = 'Ready for lending review')::integer as ready_for_review,
  count(*) filter (where primary_blocker is not null)::integer as document_gaps
from core.application_current_view
group by workspace_id;

create or replace view public.foundation_application_current_view as
select w.workspace_key, v.*
from core.application_current_view v
join platform.workspaces w on w.id = v.workspace_id;

create or replace view public.foundation_dashboard_metrics_view as
select w.workspace_key, v.*
from core.dashboard_metrics_view v
join platform.workspaces w on w.id = v.workspace_id;

create or replace function public.foundation_clear_synthetic_los(control_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, platform, ingestion, core, audit
as $$
declare
  demo_workspace_id uuid;
  before_count integer;
  after_count integer;
  affected_count integer;
begin
  if control_action not in ('archive', 'delete') then
    raise exception 'Unsupported synthetic control action: %', control_action;
  end if;

  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  select count(*)::integer into before_count
  from core.applications
  where workspace_id = demo_workspace_id
    and archived_at is null
    and (
      data_environment = 'synthetic'
      or source_system = 'SYNTHETIC_LOS'
      or application_reference ilike 'synlos-%'
    );

  if control_action = 'delete' then
    delete from core.applications
    where workspace_id = demo_workspace_id
      and (
        data_environment = 'synthetic'
        or source_system = 'SYNTHETIC_LOS'
        or application_reference ilike 'synlos-%'
      );
    get diagnostics affected_count = row_count;

    delete from ingestion.synthetic_batches
    where workspace_id = demo_workspace_id
      and status = 'active';

    insert into audit.audit_events (workspace_id, actor_type, action, entity_type, summary, metadata)
    values (
      demo_workspace_id,
      'system',
      'synthetic_batch_deleted',
      'synthetic_batches',
      'Synthetic LOS applications were deleted by a confirmed Data Hub control action.',
      jsonb_build_object('sourceSystem', 'SYNTHETIC_LOS', 'affectedApplications', affected_count)
    );
  else
    update core.applications
    set archived_at = now(), updated_at = now()
    where workspace_id = demo_workspace_id
      and archived_at is null
      and (
        data_environment = 'synthetic'
        or source_system = 'SYNTHETIC_LOS'
        or application_reference ilike 'synlos-%'
      );
    get diagnostics affected_count = row_count;

    update ingestion.synthetic_batches
    set status = 'archived', archived_at = now()
    where workspace_id = demo_workspace_id
      and status = 'active';

    insert into audit.audit_events (workspace_id, actor_type, action, entity_type, summary, metadata)
    values (
      demo_workspace_id,
      'system',
      'synthetic_batch_archived',
      'synthetic_batches',
      'Synthetic LOS applications were archived by a Data Hub control action.',
      jsonb_build_object('sourceSystem', 'SYNTHETIC_LOS', 'affectedApplications', affected_count)
    );
  end if;

  select count(*)::integer into after_count
  from core.applications
  where workspace_id = demo_workspace_id
    and archived_at is null
    and (
      data_environment = 'synthetic'
      or source_system = 'SYNTHETIC_LOS'
      or application_reference ilike 'synlos-%'
    );

  return jsonb_build_object(
    'affectedApplications', affected_count,
    'beforeActiveSyntheticCount', before_count,
    'afterActiveSyntheticCount', after_count
  );
end;
$$;
