create or replace function public.foundation_mark_synthetic_los_active(application_references text[])
returns jsonb
language plpgsql
security definer
set search_path = public, platform, core
as $$
declare
  demo_workspace_id uuid;
  affected_count integer;
begin
  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  update core.applications
  set
    archived_at = null,
    source_system = 'SYNTHETIC_LOS',
    data_environment = 'synthetic',
    updated_at = now()
  where workspace_id = demo_workspace_id
    and application_reference = any(application_references);

  get diagnostics affected_count = row_count;

  return jsonb_build_object('affectedApplications', affected_count);
end;
$$;
