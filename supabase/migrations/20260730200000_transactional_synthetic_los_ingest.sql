create or replace function public.foundation_ingest_synthetic_los_batch(
  applications_payload jsonb,
  raw_rows_payload jsonb,
  scenario text,
  seed text,
  target_size integer,
  generation_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = public, platform, ingestion, core, lineage, audit
as $$
declare
  demo_workspace_id uuid;
  connection_id uuid;
  import_result jsonb;
  import_batch_id uuid;
  committed_ingestion_run_id uuid;
  details_result jsonb;
  dataset_pk uuid;
  batch_pk uuid;
  synthetic_batch_key text;
  application_refs text[];
  source_record_refs text[];
  after_count integer;
  document_count integer;
  error_message text;
  failed_run_id uuid;
begin
  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  select id into connection_id
  from platform.source_connections
  where workspace_id = demo_workspace_id
    and source_system = 'SYNTHETIC_LOS'
  limit 1;

  begin
    if jsonb_typeof(applications_payload) <> 'array'
      or jsonb_array_length(applications_payload) = 0 then
      raise exception 'No valid Synthetic LOS applications were provided.';
    end if;

    import_result := public.foundation_import_applications(
      'Synthetic LOS',
      applications_payload,
      raw_rows_payload
    );
    import_batch_id := (import_result ->> 'importBatchId')::uuid;

    select import_batches.ingestion_run_id into committed_ingestion_run_id
    from ingestion.import_batches
    where id = import_batch_id;

    select array_agg(value ->> 'id') into application_refs
    from jsonb_array_elements(applications_payload);

    select array_agg('SYNTHETIC_LOS-' || (value ->> 'sourceApplicationId')) into source_record_refs
    from jsonb_array_elements(raw_rows_payload);

    perform public.foundation_mark_synthetic_los_active(application_refs);
    details_result := public.foundation_persist_synthetic_los_details(raw_rows_payload);

    select count(*)::integer into after_count
    from core.applications
    where workspace_id = demo_workspace_id
      and archived_at is null
      and application_reference ilike 'synlos-%';

    select count(*)::integer into document_count
    from core.documents d
    join core.applications a on a.id = d.application_id
    where a.workspace_id = demo_workspace_id
      and a.application_reference = any(application_refs);

    insert into ingestion.synthetic_datasets (
      workspace_id, dataset_id, name, scenario, seed, target_size, status, archived_at
    )
    values (
      demo_workspace_id,
      'demo-synthetic-los',
      'LOS Source Simulator demo portfolio',
      scenario,
      seed,
      target_size,
      'active',
      null
    )
    on conflict (workspace_id, dataset_id)
    do update set
      scenario = excluded.scenario,
      seed = excluded.seed,
      target_size = excluded.target_size,
      status = 'active',
      archived_at = null
    returning id into dataset_pk;

    synthetic_batch_key := 'synlos-' || import_batch_id::text;

    insert into ingestion.synthetic_batches (
      workspace_id, synthetic_dataset_id, batch_id, name, scenario, seed, target_size,
      generation_mode, active_application_count, status, ingestion_run_id, source_connection_id
    )
    values (
      demo_workspace_id,
      dataset_pk,
      synthetic_batch_key,
      scenario || ' ' || generation_mode,
      scenario,
      seed,
      target_size,
      generation_mode,
      after_count,
      'active',
      committed_ingestion_run_id,
      connection_id
    )
    on conflict (workspace_id, batch_id)
    do update set
      active_application_count = excluded.active_application_count,
      status = 'active',
      archived_at = null
    returning id into batch_pk;

    update core.applications
    set
      synthetic_dataset_id = dataset_pk,
      synthetic_batch_id = batch_pk,
      data_environment = 'synthetic'
    where workspace_id = demo_workspace_id
      and application_reference = any(application_refs);

    update ingestion.raw_source_records
    set
      synthetic_dataset_id = dataset_pk,
      synthetic_batch_id = batch_pk,
      data_environment = 'synthetic'
    where workspace_id = demo_workspace_id
      and source_system = 'SYNTHETIC_LOS'
      and source_record_id = any(source_record_refs);

    return jsonb_build_object(
      'committed', true,
      'ingestionRunId', committed_ingestion_run_id,
      'importBatchId', import_batch_id,
      'rawRecordsInserted', jsonb_array_length(raw_rows_payload),
      'applicationsPersisted', jsonb_array_length(applications_payload),
      'partiesCreated', jsonb_array_length(applications_payload),
      'documentsCreated', document_count,
      'interactionsCreated', coalesce((details_result ->> 'interactions')::integer, 0),
      'normalizedEntityCounts', details_result,
      'syntheticDatasetId', dataset_pk,
      'syntheticBatchId', batch_pk,
      'afterActiveSyntheticCount', after_count
    );
  exception when others then
    error_message := sqlerrm;

    insert into ingestion.ingestion_runs (
      workspace_id, source_connection_id, source_system, status, started_at, completed_at,
      records_received, records_processed, records_failed, processing_error
    )
    values (
      demo_workspace_id,
      connection_id,
      'SYNTHETIC_LOS',
      'failed',
      now(),
      now(),
      case when jsonb_typeof(raw_rows_payload) = 'array' then jsonb_array_length(raw_rows_payload) else 0 end,
      0,
      case when jsonb_typeof(raw_rows_payload) = 'array' then jsonb_array_length(raw_rows_payload) else 0 end,
      error_message
    )
    returning id into failed_run_id;

    insert into audit.audit_events (
      workspace_id, actor_type, action, entity_type, entity_id, summary, metadata
    )
    values (
      demo_workspace_id,
      'system',
      'synthetic_los_ingestion_failed',
      'ingestion.ingestion_runs',
      failed_run_id,
      'Synthetic LOS ingestion failed and no application records were committed.',
      jsonb_build_object('error', error_message)
    );

    return jsonb_build_object(
      'committed', false,
      'ingestionRunId', failed_run_id,
      'error', error_message,
      'rawRecordsInserted', 0,
      'applicationsPersisted', 0,
      'partiesCreated', 0,
      'documentsCreated', 0,
      'interactionsCreated', 0
    );
  end;
end;
$$;
