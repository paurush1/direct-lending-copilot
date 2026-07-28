-- Synthetic Direct Lending Copilot integration demo seed.
-- This seed creates only APP-INTEGRATION-DEMO-001 for a controlled sandbox flow.
-- It is not production lender data and is safe to reset.

delete from audit_events where application_id = 'APP-INTEGRATION-DEMO-001';
delete from decision_traces where application_id = 'APP-INTEGRATION-DEMO-001';
delete from policy_evaluations where application_id = 'APP-INTEGRATION-DEMO-001';
delete from source_events where application_id = 'APP-INTEGRATION-DEMO-001';
delete from customer_interactions where application_id = 'APP-INTEGRATION-DEMO-001';
delete from documents where application_id = 'APP-INTEGRATION-DEMO-001';
delete from applications where id = 'APP-INTEGRATION-DEMO-001';

insert into applications (
  id,
  customer_name,
  lifecycle_stage,
  operational_status,
  readiness_score,
  friction_score,
  operating_queue,
  primary_blocker,
  owner_team,
  days_in_status,
  valuation_status,
  updated_at
) values (
  'APP-INTEGRATION-DEMO-001',
  'Alex Morgan',
  'Evidence and verification',
  'Customer action required',
  54,
  76,
  'Rescue now',
  'Payout statement missing',
  'Refinance pod',
  8,
  'Reviewed',
  now()
);

insert into documents (
  application_id,
  document_type,
  document_name,
  status,
  required,
  blocker,
  source_system,
  source_record_id,
  updated_at
) values (
  'APP-INTEGRATION-DEMO-001',
  'Payout statement',
  'Current lender payout statement',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-1001',
  now()
);

insert into customer_interactions (
  application_id,
  channel,
  interaction_type,
  summary,
  unresolved_question,
  promised_action,
  occurred_at,
  source_system,
  source_record_id
) values
(
  'APP-INTEGRATION-DEMO-001',
  'Web chat',
  'Customer question',
  'Customer asked which payout document is required for the refinance.',
  'Which exact payout statement should I request from my current lender?',
  'Send payout statement guidance.',
  now() - interval '5 days',
  'MOCK_CRM',
  'CRM-EXT-2001'
),
(
  'APP-INTEGRATION-DEMO-001',
  'Phone',
  'Repeat contact',
  'Customer contacted support again because the application had not progressed.',
  'Why has the application not moved after I uploaded other documents?',
  'Specialist callback requested.',
  now() - interval '2 days',
  'MOCK_CRM',
  'CRM-EXT-2002'
);
