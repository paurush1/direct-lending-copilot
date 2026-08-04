-- Resolve Supabase Security Advisor warnings for the public demo facade.
--
-- The application reads and writes these objects through server-side Next.js
-- routes using the Supabase service role. Browser clients should not be able
-- to read or mutate the legacy public integration tables directly.

alter table if exists public.applications enable row level security;
alter table if exists public.documents enable row level security;
alter table if exists public.customer_interactions enable row level security;
alter table if exists public.source_events enable row level security;
alter table if exists public.policy_evaluations enable row level security;
alter table if exists public.decision_traces enable row level security;
alter table if exists public.audit_events enable row level security;

revoke all on table public.applications from anon, authenticated;
revoke all on table public.documents from anon, authenticated;
revoke all on table public.customer_interactions from anon, authenticated;
revoke all on table public.source_events from anon, authenticated;
revoke all on table public.policy_evaluations from anon, authenticated;
revoke all on table public.decision_traces from anon, authenticated;
revoke all on table public.audit_events from anon, authenticated;

grant all on table public.applications to service_role;
grant all on table public.documents to service_role;
grant all on table public.customer_interactions to service_role;
grant all on table public.source_events to service_role;
grant all on table public.policy_evaluations to service_role;
grant all on table public.decision_traces to service_role;
grant all on table public.audit_events to service_role;

grant usage on schema platform, ingestion, core, catalogue, decisioning, lineage, audit to service_role;
grant select on all tables in schema platform, ingestion, core, catalogue, decisioning, lineage, audit to service_role;

-- Public facade views should use the permissions of the querying role instead
-- of the postgres owner. This removes "Security Definer View" warnings while
-- preserving server-side service-role access.
alter view if exists public.foundation_workspaces set (security_invoker = true);
alter view if exists public.foundation_application_current_view set (security_invoker = true);
alter view if exists public.foundation_dashboard_metrics_view set (security_invoker = true);
alter view if exists public.foundation_import_history_view set (security_invoker = true);
alter view if exists public.foundation_lenders set (security_invoker = true);
alter view if exists public.foundation_brands set (security_invoker = true);
alter view if exists public.foundation_products set (security_invoker = true);
alter view if exists public.foundation_product_source_versions set (security_invoker = true);
alter view if exists public.foundation_product_variants set (security_invoker = true);
alter view if exists public.foundation_product_rates set (security_invoker = true);
alter view if exists public.foundation_product_fees set (security_invoker = true);
alter view if exists public.foundation_product_features set (security_invoker = true);
alter view if exists public.foundation_product_limits set (security_invoker = true);
alter view if exists public.foundation_product_requirements set (security_invoker = true);
alter view if exists public.foundation_application_product_selections set (security_invoker = true);

revoke all on table public.foundation_workspaces from anon, authenticated;
revoke all on table public.foundation_application_current_view from anon, authenticated;
revoke all on table public.foundation_dashboard_metrics_view from anon, authenticated;
revoke all on table public.foundation_import_history_view from anon, authenticated;
revoke all on table public.foundation_lenders from anon, authenticated;
revoke all on table public.foundation_brands from anon, authenticated;
revoke all on table public.foundation_products from anon, authenticated;
revoke all on table public.foundation_product_source_versions from anon, authenticated;
revoke all on table public.foundation_product_variants from anon, authenticated;
revoke all on table public.foundation_product_rates from anon, authenticated;
revoke all on table public.foundation_product_fees from anon, authenticated;
revoke all on table public.foundation_product_features from anon, authenticated;
revoke all on table public.foundation_product_limits from anon, authenticated;
revoke all on table public.foundation_product_requirements from anon, authenticated;
revoke all on table public.foundation_application_product_selections from anon, authenticated;

grant select on table public.foundation_workspaces to service_role;
grant select on table public.foundation_application_current_view to service_role;
grant select on table public.foundation_dashboard_metrics_view to service_role;
grant select on table public.foundation_import_history_view to service_role;
grant select on table public.foundation_lenders to service_role;
grant select on table public.foundation_brands to service_role;
grant select on table public.foundation_products to service_role;
grant select on table public.foundation_product_source_versions to service_role;
grant select on table public.foundation_product_variants to service_role;
grant select on table public.foundation_product_rates to service_role;
grant select on table public.foundation_product_fees to service_role;
grant select on table public.foundation_product_features to service_role;
grant select on table public.foundation_product_limits to service_role;
grant select on table public.foundation_product_requirements to service_role;
grant select on table public.foundation_application_product_selections to service_role;
