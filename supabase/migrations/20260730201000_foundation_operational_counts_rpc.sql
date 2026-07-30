create or replace function public.foundation_operational_counts()
returns jsonb
language plpgsql
security definer
set search_path = public, platform, ingestion, core, audit
as $$
declare
  demo_workspace_id uuid;
  application_count integer;
  document_count integer;
  interaction_count integer;
  source_record_count integer;
  audit_event_count integer;
begin
  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  select count(*)::integer into application_count
  from core.applications
  where workspace_id = demo_workspace_id
    and archived_at is null;

  select count(*)::integer into document_count
  from core.documents
  where workspace_id = demo_workspace_id;

  select count(*)::integer into interaction_count
  from core.interactions
  where workspace_id = demo_workspace_id;

  select count(*)::integer into source_record_count
  from ingestion.raw_source_records
  where workspace_id = demo_workspace_id;

  select count(*)::integer into audit_event_count
  from audit.audit_events
  where workspace_id = demo_workspace_id;

  return jsonb_build_object(
    'applications', application_count,
    'documents', document_count,
    'customerInteractions', interaction_count,
    'sourceEvents', source_record_count,
    'auditEvents', audit_event_count
  );
end;
$$;
