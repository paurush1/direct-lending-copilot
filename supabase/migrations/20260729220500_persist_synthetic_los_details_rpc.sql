create or replace function public.foundation_persist_synthetic_los_details(records_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, platform, core
as $$
declare
  demo_workspace_id uuid;
  record_item jsonb;
  app_id uuid;
  primary_party_id uuid;
  generated_property_id uuid;
  applicant jsonb;
  income_item jsonb;
  liability_item jsonb;
  contact_count integer;
  interaction_index integer;
  last_activity_at timestamptz;
  person_count integer := 0;
  contact_row_count integer := 0;
  address_count integer := 0;
  employment_count integer := 0;
  income_count integer := 0;
  liability_count integer := 0;
  property_count integer := 0;
  valuation_count integer := 0;
  interaction_count integer := 0;
begin
  select id into demo_workspace_id
  from platform.workspaces
  where workspace_key = 'synthetic-demo'
  limit 1;

  if demo_workspace_id is null then
    raise exception 'Synthetic demo workspace has not been seeded.';
  end if;

  for record_item in select value from jsonb_array_elements(coalesce(records_payload, '[]'::jsonb))
  loop
    select id into app_id
    from core.applications
    where workspace_id = demo_workspace_id
      and application_reference = record_item ->> 'sourceApplicationId'
    limit 1;

    if app_id is null then
      continue;
    end if;

    select ap.party_id into primary_party_id
    from core.application_parties ap
    where ap.workspace_id = demo_workspace_id
      and ap.application_id = app_id
      and ap.role = 'primary_applicant'
    limit 1;

    if primary_party_id is not null then
      delete from core.party_contacts where workspace_id = demo_workspace_id and party_id = primary_party_id;
      delete from core.party_addresses where workspace_id = demo_workspace_id and party_id = primary_party_id;
      delete from core.employments where workspace_id = demo_workspace_id and party_id = primary_party_id;
      delete from core.income_sources where workspace_id = demo_workspace_id and party_id = primary_party_id;
      delete from core.liabilities where workspace_id = demo_workspace_id and party_id = primary_party_id;
    end if;

    delete from core.interactions
    where workspace_id = demo_workspace_id
      and application_id = app_id
      and source_system = 'SYNTHETIC_LOS';

    delete from core.valuations
    where workspace_id = demo_workspace_id
      and application_id = app_id;

    delete from core.application_securities
    where workspace_id = demo_workspace_id
      and application_id = app_id;

    delete from core.properties
    where workspace_id = demo_workspace_id
      and property_reference = (record_item ->> 'sourceApplicationId') || '-property';

    applicant := record_item #> '{applicants,0}';

    if primary_party_id is not null and applicant is not null then
      insert into core.persons (workspace_id, party_id, first_name, last_name, residency_status)
      values (
        demo_workspace_id,
        primary_party_id,
        split_part(applicant ->> 'fullName', ' ', 1),
        nullif(regexp_replace(applicant ->> 'fullName', '^[^ ]+ ?', ''), ''),
        case when coalesce((applicant ->> 'australianResident')::boolean, false)
          then 'Australian resident'
          else 'Not confirmed'
        end
      )
      on conflict (workspace_id, party_id)
      do update set
        first_name = excluded.first_name,
        last_name = excluded.last_name,
        residency_status = excluded.residency_status,
        updated_at = now();
      person_count := person_count + 1;

      insert into core.party_contacts (workspace_id, party_id, contact_type, contact_value, is_primary)
      values (
        demo_workspace_id,
        primary_party_id,
        'mobile',
        case when coalesce((applicant ->> 'mobilePresent')::boolean, false)
          then '+61400000000'
          else 'not supplied'
        end,
        true
      );
      contact_row_count := contact_row_count + 1;

      insert into core.party_addresses (workspace_id, party_id, address_type, line_1, suburb, state, postcode, country_code)
      values (
        demo_workspace_id,
        primary_party_id,
        'residential',
        'Synthetic source address',
        'Demo Suburb',
        coalesce(record_item #>> '{property,addressState}', 'NSW'),
        '2000',
        'AU'
      );
      address_count := address_count + 1;

      for income_item in select value from jsonb_array_elements(coalesce(record_item -> 'employmentIncome', '[]'::jsonb))
      loop
        insert into core.employments (workspace_id, party_id, employment_type, employer_name)
        values (demo_workspace_id, primary_party_id, income_item ->> 'employmentType', 'Synthetic employer');
        employment_count := employment_count + 1;

        insert into core.income_sources (workspace_id, party_id, income_type, amount, frequency, evidence_status)
        values (
          demo_workspace_id,
          primary_party_id,
          coalesce(applicant ->> 'incomeType', 'Salary'),
          nullif(income_item ->> 'annualIncome', '')::numeric,
          'annual',
          income_item ->> 'evidenceStatus'
        );
        income_count := income_count + 1;
      end loop;

      for liability_item in select value from jsonb_array_elements(coalesce(record_item -> 'liabilities', '[]'::jsonb))
      loop
        insert into core.liabilities (workspace_id, party_id, liability_type, balance, repayment_amount)
        values (
          demo_workspace_id,
          primary_party_id,
          liability_item ->> 'type',
          nullif(liability_item ->> 'balance', '')::numeric,
          round(coalesce(nullif(liability_item ->> 'balance', '')::numeric, 0) * 0.004)
        );
        liability_count := liability_count + 1;
      end loop;
    end if;

    insert into core.properties (
      workspace_id, property_reference, address_summary, estimated_value, occupancy_type
    )
    values (
      demo_workspace_id,
      (record_item ->> 'sourceApplicationId') || '-property',
      coalesce(record_item #>> '{property,titleType}', 'Torrens') || ' property, ' || coalesce(record_item #>> '{property,addressState}', 'NSW'),
      nullif(record_item #>> '{loanRequest,propertyValue}', '')::numeric,
      record_item #>> '{loanRequest,occupancyType}'
    )
    returning id into generated_property_id;
    property_count := property_count + 1;

    insert into core.application_securities (workspace_id, application_id, property_id, security_rank)
    values (demo_workspace_id, app_id, generated_property_id, 1)
    on conflict (workspace_id, application_id, property_id) do nothing;

    insert into core.valuations (
      workspace_id, property_id, application_id, valuation_status, valuation_amount, provider, reviewed_at
    )
    values (
      demo_workspace_id,
      generated_property_id,
      app_id,
      coalesce(record_item ->> 'valuationStatus', 'Not required'),
      case when record_item ->> 'valuationStatus' = 'Reviewed'
        then nullif(record_item #>> '{loanRequest,propertyValue}', '')::numeric
        else null
      end,
      'Synthetic valuation provider',
      case when record_item ->> 'valuationStatus' = 'Reviewed' then now() else null end
    );
    valuation_count := valuation_count + 1;

    contact_count := greatest(1, coalesce(nullif(record_item #>> '{customerActivitySignals,contactCount}', '')::integer, 1));
    last_activity_at := coalesce(nullif(record_item #>> '{sourceTimestamps,lastCustomerActivityAt}', '')::timestamptz, now());

    for interaction_index in 1..contact_count loop
      insert into core.interactions (
        workspace_id, application_id, party_id, source_system, source_record_id, channel,
        direction, interaction_type, summary, unresolved_question, promised_action, sentiment,
        occurred_at, updated_at
      )
      values (
        demo_workspace_id,
        app_id,
        primary_party_id,
        'SYNTHETIC_LOS',
        (record_item ->> 'sourceApplicationId') || '-interaction-' || interaction_index::text,
        record_item #>> '{customerActivitySignals,lastContactChannel}',
        case when interaction_index % 2 = 0 then 'outbound' else 'inbound' end,
        case when interaction_index = contact_count then 'Latest customer activity' else 'Prior customer contact' end,
        case when interaction_index = contact_count
          then 'Synthetic LOS customer activity: ' || coalesce(record_item #>> '{customerActivitySignals,sentiment}', 'uncertain') || '.'
          else 'Synthetic LOS historical contact.'
        end,
        case when interaction_index = contact_count and coalesce((record_item #>> '{customerActivitySignals,unresolvedQuestion}')::boolean, false)
          then 'Customer still needs a clear next step.'
          else null
        end,
        case when coalesce((record_item #>> '{customerActivitySignals,unresolvedQuestion}')::boolean, false)
          then 'Customer operations to provide a clear update.'
          else 'No unresolved action.'
        end,
        record_item #>> '{customerActivitySignals,sentiment}',
        last_activity_at - ((contact_count - interaction_index) || ' days')::interval,
        now()
      );
      interaction_count := interaction_count + 1;
    end loop;
  end loop;

  return jsonb_build_object(
    'persons', person_count,
    'contacts', contact_row_count,
    'addresses', address_count,
    'employments', employment_count,
    'incomeSources', income_count,
    'liabilities', liability_count,
    'properties', property_count,
    'valuations', valuation_count,
    'interactions', interaction_count
  );
end;
$$;
