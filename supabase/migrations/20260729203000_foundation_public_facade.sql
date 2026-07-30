create or replace view public.foundation_workspaces as
select id, workspace_key, name, environment, created_at, updated_at
from platform.workspaces;

create or replace view public.foundation_application_current_view as
select w.workspace_key, v.*
from core.application_current_view v
join platform.workspaces w on w.id = v.workspace_id;

create or replace view public.foundation_dashboard_metrics_view as
select w.workspace_key, v.*
from core.dashboard_metrics_view v
join platform.workspaces w on w.id = v.workspace_id;

create or replace view public.foundation_import_history_view as
select
  w.workspace_key,
  b.*,
  coalesce(
    jsonb_agg(to_jsonb(r) order by r.row_number) filter (where r.id is not null),
    '[]'::jsonb
  ) as import_rows
from ingestion.import_batches b
join platform.workspaces w on w.id = b.workspace_id
left join ingestion.import_rows r on r.import_batch_id = b.id
group by w.workspace_key, b.id;

create or replace view public.foundation_lenders as
select w.workspace_key, l.*
from catalogue.lenders l
join platform.workspaces w on w.id = l.workspace_id;

create or replace view public.foundation_brands as
select w.workspace_key, b.*
from catalogue.brands b
join platform.workspaces w on w.id = b.workspace_id;

create or replace view public.foundation_products as
select w.workspace_key, p.*
from catalogue.products p
join platform.workspaces w on w.id = p.workspace_id;

create or replace view public.foundation_product_source_versions as
select w.workspace_key, s.*
from catalogue.product_source_versions s
join platform.workspaces w on w.id = s.workspace_id;

create or replace view public.foundation_product_variants as
select w.workspace_key, v.*
from catalogue.product_variants v
join platform.workspaces w on w.id = v.workspace_id;

create or replace view public.foundation_product_rates as
select w.workspace_key, r.*
from catalogue.product_rates r
join platform.workspaces w on w.id = r.workspace_id;

create or replace view public.foundation_product_fees as
select w.workspace_key, f.*
from catalogue.product_fees f
join platform.workspaces w on w.id = f.workspace_id;

create or replace view public.foundation_product_features as
select w.workspace_key, f.*
from catalogue.product_features f
join platform.workspaces w on w.id = f.workspace_id;

create or replace view public.foundation_product_limits as
select w.workspace_key, l.*
from catalogue.product_limits l
join platform.workspaces w on w.id = l.workspace_id;

create or replace view public.foundation_product_requirements as
select w.workspace_key, r.*
from catalogue.product_requirements r
join platform.workspaces w on w.id = r.workspace_id;

create or replace view public.foundation_application_product_selections as
select w.workspace_key, s.*
from catalogue.application_product_selections s
join platform.workspaces w on w.id = s.workspace_id;

create or replace function public.foundation_import_applications(
  import_source text,
  applications_payload jsonb,
  raw_rows_payload jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, platform, ingestion, core, decisioning, lineage, audit
as $$
declare
  demo_workspace_id uuid;
  connection_id uuid;
  resolved_source_system text;
  now_ts timestamptz := now();
  run_id uuid;
  batch_id uuid;
  app jsonb;
  raw_payload jsonb;
  imported_ids uuid[] := '{}';
  app_index integer := 0;
  source_record text;
  raw_record_id uuid;
  party_id uuid;
  core_application_id uuid;
  document_item jsonb;
  support_note jsonb;
  readiness_score integer;
  friction_score integer;
begin
  if jsonb_typeof(applications_payload) <> 'array' or jsonb_array_length(applications_payload) = 0 then
    raise exception 'No valid applications were provided for import.';
  end if;

  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  resolved_source_system := case import_source
    when 'Uploaded CSV' then 'UPLOAD_CSV'
    when 'Manual entry' then 'MANUAL_ENTRY'
    when 'Synthetic demo data' then 'SYNTHETIC_SEED'
    else 'UPLOAD_JSON'
  end;

  select id into connection_id
  from platform.source_connections
  where workspace_id = demo_workspace_id and source_connections.source_system = resolved_source_system
  limit 1;

  insert into ingestion.ingestion_runs (
    workspace_id, source_connection_id, source_system, status, started_at, completed_at,
    records_received, records_processed
  )
  values (
    demo_workspace_id, connection_id, resolved_source_system, 'successful', now_ts, now_ts,
    jsonb_array_length(applications_payload), jsonb_array_length(applications_payload)
  )
  returning id into run_id;

  insert into ingestion.import_batches (
    workspace_id, ingestion_run_id, source_type, status, row_count, valid_row_count,
    invalid_row_count, confirmed_at
  )
  values (
    demo_workspace_id, run_id, import_source, 'confirmed', jsonb_array_length(applications_payload),
    jsonb_array_length(applications_payload), 0, now_ts
  )
  returning id into batch_id;

  for app in select value from jsonb_array_elements(applications_payload)
  loop
    app_index := app_index + 1;
    raw_payload := coalesce(raw_rows_payload -> (app_index - 1), app);
    source_record := resolved_source_system || '-' || (app ->> 'id');

    insert into ingestion.raw_source_records (
      workspace_id, source_connection_id, ingestion_run_id, source_system, source_entity_type,
      source_record_id, schema_version, payload, payload_hash, received_at, processing_status
    )
    values (
      demo_workspace_id, connection_id, run_id, resolved_source_system, 'application_import_row',
      source_record, 'direct-lending-import-v1', raw_payload, md5(raw_payload::text), now_ts, 'processed'
    )
    on conflict (workspace_id, source_system, source_entity_type, source_record_id, payload_hash)
    do update set received_at = excluded.received_at, processing_status = 'processed'
    returning id into raw_record_id;

    select id into party_id
    from core.parties
    where workspace_id = demo_workspace_id and external_reference = app ->> 'id'
    limit 1;

    if party_id is null then
      insert into core.parties (workspace_id, party_type, display_name, external_reference)
      values (demo_workspace_id, 'person', app #>> '{customerProfile,customerName}', app ->> 'id')
      returning id into party_id;
    end if;

    insert into core.applications (
      workspace_id, application_reference, lifecycle_stage, operational_status, operating_queue,
      primary_blocker, owner_team, days_in_status, source_system, source_record_id, updated_at
    )
    values (
      demo_workspace_id,
      app ->> 'id',
      app ->> 'lifecycleStage',
      app ->> 'operationalStatus',
      coalesce(app #>> '{persistedOperatingState,operatingQueue}', app ->> 'stage'),
      app ->> 'primaryBlocker',
      app ->> 'ownerTeam',
      coalesce((app ->> 'daysInCurrentStage')::integer, 0),
      resolved_source_system,
      source_record,
      now_ts
    )
    on conflict (workspace_id, application_reference)
    do update set
      lifecycle_stage = excluded.lifecycle_stage,
      operational_status = excluded.operational_status,
      operating_queue = excluded.operating_queue,
      primary_blocker = excluded.primary_blocker,
      owner_team = excluded.owner_team,
      days_in_status = excluded.days_in_status,
      source_system = excluded.source_system,
      source_record_id = excluded.source_record_id,
      updated_at = excluded.updated_at
    returning id into core_application_id;

    delete from core.documents
    where workspace_id = demo_workspace_id and application_id = core_application_id and documents.source_system = resolved_source_system;
    delete from core.interactions
    where workspace_id = demo_workspace_id and application_id = core_application_id and interactions.source_system = resolved_source_system;
    delete from decisioning.readiness_assessments
    where workspace_id = demo_workspace_id and application_id = core_application_id;
    delete from decisioning.friction_assessments
    where workspace_id = demo_workspace_id and application_id = core_application_id;
    delete from lineage.source_record_links
    where workspace_id = demo_workspace_id and canonical_entity_type = 'core.applications' and canonical_entity_id = core_application_id;
    delete from lineage.field_lineage
    where workspace_id = demo_workspace_id and canonical_entity_type = 'core.applications' and canonical_entity_id = core_application_id;

    insert into core.application_parties (workspace_id, application_id, party_id, role)
    values (demo_workspace_id, core_application_id, party_id, 'primary_applicant')
    on conflict (workspace_id, application_id, party_id, role) do nothing;

    insert into core.loan_requests (
      workspace_id, application_id, loan_purpose, requested_amount, estimated_property_value,
      estimated_lvr, repayment_type, occupancy_type, refinance_lender, settlement_urgency
    )
    values (
      demo_workspace_id,
      core_application_id,
      app #>> '{loanRequest,loanPurpose}',
      (app #>> '{loanRequest,requestedAmount}')::numeric,
      nullif(app #>> '{loanRequest,estimatedPropertyValue}', '')::numeric,
      nullif(app #>> '{loanRequest,estimatedLvr}', '')::numeric / 100,
      app #>> '{loanRequest,repaymentType}',
      app #>> '{loanRequest,occupancyType}',
      app #>> '{loanRequest,refinanceLender}',
      app #>> '{loanRequest,settlementUrgency}'
    )
    on conflict (workspace_id, application_id)
    do update set
      loan_purpose = excluded.loan_purpose,
      requested_amount = excluded.requested_amount,
      estimated_property_value = excluded.estimated_property_value,
      estimated_lvr = excluded.estimated_lvr,
      repayment_type = excluded.repayment_type,
      occupancy_type = excluded.occupancy_type,
      refinance_lender = excluded.refinance_lender,
      settlement_urgency = excluded.settlement_urgency;

    for document_item in select value from jsonb_array_elements(coalesce(app -> 'documents', '[]'::jsonb))
    loop
      insert into core.documents (
        workspace_id, application_id, document_type, document_name, status, required, blocker,
        source_system, source_record_id, received_at, reviewed_at, updated_at
      )
      values (
        demo_workspace_id,
        core_application_id,
        document_item ->> 'type',
        document_item ->> 'name',
        document_item ->> 'status',
        coalesce((document_item ->> 'required')::boolean, true),
        coalesce((document_item ->> 'blocker')::boolean, false),
        resolved_source_system,
        source_record || '-' || (document_item ->> 'id'),
        case when document_item ? 'receivedDate' then (document_item ->> 'receivedDate')::date else null end,
        case when document_item ? 'reviewedDate' then (document_item ->> 'reviewedDate')::date else null end,
        now_ts
      );
    end loop;

    for support_note in select value from jsonb_array_elements(coalesce(app -> 'supportNotes', '[]'::jsonb))
    loop
      insert into core.interactions (
        workspace_id, application_id, channel, interaction_type, summary, unresolved_question,
        promised_action, occurred_at, source_system, source_record_id
      )
      values (
        demo_workspace_id,
        core_application_id,
        support_note ->> 'channel',
        support_note ->> 'noteType',
        support_note ->> 'summary',
        support_note ->> 'unresolvedQuestion',
        support_note ->> 'promisedAction',
        ((support_note ->> 'date')::date)::timestamptz,
        resolved_source_system,
        source_record || '-' || (support_note ->> 'id')
      );
    end loop;

    readiness_score := coalesce(
      nullif(app #>> '{persistedImportScores,readinessScore}', '')::integer,
      nullif(app #>> '{persistedOperatingState,readinessScore}', '')::integer,
      0
    );
    friction_score := coalesce(
      nullif(app #>> '{persistedImportScores,frictionScore}', '')::integer,
      nullif(app #>> '{persistedOperatingState,frictionScore}', '')::integer,
      0
    );

    insert into decisioning.readiness_assessments (
      workspace_id, application_id, readiness_score, readiness_label, component_ledger, assessed_at
    )
    values (
      demo_workspace_id,
      core_application_id,
      readiness_score,
      case
        when readiness_score >= 84 then 'Settlement prep ready'
        when readiness_score >= 66 then 'Lending review ready'
        when readiness_score >= 42 then 'Customer action required'
        else 'Not ready'
      end,
      jsonb_build_object('source', resolved_source_system),
      now_ts
    );

    insert into decisioning.friction_assessments (
      workspace_id, application_id, friction_score, friction_label, component_ledger, assessed_at
    )
    values (
      demo_workspace_id,
      core_application_id,
      friction_score,
      case
        when friction_score >= 75 then 'At risk of abandonment'
        when friction_score >= 55 then 'High friction'
        when friction_score >= 30 then 'Moderate friction'
        else 'Low friction'
      end,
      jsonb_build_object('source', resolved_source_system),
      now_ts
    );

    insert into ingestion.import_rows (
      workspace_id, import_batch_id, raw_source_record_id, row_number, payload,
      validation_status, validation_errors, canonical_application_id
    )
    values (
      demo_workspace_id, batch_id, raw_record_id, app_index, raw_payload,
      'valid', '{}', core_application_id
    );

    insert into lineage.source_record_links (
      workspace_id, raw_source_record_id, source_system, source_entity_type, source_record_id,
      canonical_entity_type, canonical_entity_id
    )
    values (
      demo_workspace_id, raw_record_id, resolved_source_system, 'application_import_row', source_record,
      'core.applications', core_application_id
    );

    insert into lineage.field_lineage (
      workspace_id, canonical_entity_type, canonical_entity_id, canonical_field,
      raw_source_record_id, source_json_path, uploaded_column, transformation_rule
    )
    values (
      demo_workspace_id, 'core.applications', core_application_id, 'application_reference',
      raw_record_id, '$.id', 'id', 'Persist imported application row into normalized core application.'
    );

    imported_ids := array_append(imported_ids, core_application_id);
  end loop;

  insert into audit.audit_events (workspace_id, actor_type, action, entity_type, entity_id, summary, metadata)
  values (
    demo_workspace_id,
    'system',
    'import_applications',
    'ingestion.import_batches',
    batch_id,
    'Imported ' || jsonb_array_length(applications_payload)::text || ' application(s) into normalized Supabase tables.',
    jsonb_build_object('source', import_source, 'importBatchId', batch_id)
  );

  return jsonb_build_object(
    'importBatchId', batch_id,
    'importedApplicationIds', to_jsonb(imported_ids),
    'rowCount', jsonb_array_length(applications_payload),
    'validRowCount', jsonb_array_length(applications_payload)
  );
end;
$$;
