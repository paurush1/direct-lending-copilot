-- Synthetic Direct Lending Copilot integration demo seed.
-- This seed creates exactly four controlled demo applications.
-- It is not production lender data and is safe to rerun.

delete from audit_events where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from decision_traces where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from policy_evaluations where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from source_events where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from customer_interactions where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from documents where application_id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);
delete from applications where id in (
  'APP-INTEGRATION-DEMO-001',
  'APP-INTEGRATION-DEMO-002',
  'APP-INTEGRATION-DEMO-003',
  'APP-INTEGRATION-DEMO-004'
);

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
) values
(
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
),
(
  'APP-INTEGRATION-DEMO-002',
  'Priya and Arun Mehta',
  'Evidence and verification',
  'Customer action required',
  42,
  68,
  'Documents pending',
  'Income evidence incomplete',
  'Home buyer pod',
  4,
  'Reviewed',
  now()
),
(
  'APP-INTEGRATION-DEMO-003',
  'Emily Carter',
  'Evidence and verification',
  'Third-party action required',
  66,
  45,
  'Valuation pending',
  'Valuation outcome pending',
  'Home buyer pod',
  3,
  'Pending',
  now()
),
(
  'APP-INTEGRATION-DEMO-004',
  'Daniel Brooks',
  'Evidence and verification',
  'Customer action required',
  72,
  48,
  'Documents pending',
  'Rental income evidence incomplete',
  'Investor servicing pod',
  5,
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
) values
(
  'APP-INTEGRATION-DEMO-001',
  'Payout statement',
  'Current lender payout statement',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-1001',
  now()
),
(
  'APP-INTEGRATION-DEMO-002',
  'Latest payslips',
  'Latest payslips',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-2001',
  now()
),
(
  'APP-INTEGRATION-DEMO-002',
  'Bonus income evidence',
  'Bonus income evidence',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-2002',
  now()
),
(
  'APP-INTEGRATION-DEMO-003',
  'Valuation outcome',
  'Valuation outcome',
  'Required',
  true,
  false,
  'MOCK_VALUATION_PROVIDER',
  'VAL-EXT-3001',
  now()
),
(
  'APP-INTEGRATION-DEMO-004',
  'Rental income statement',
  'Rental income statement',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-4001',
  now()
),
(
  'APP-INTEGRATION-DEMO-004',
  'Lease agreement',
  'Current lease agreement',
  'Missing',
  true,
  true,
  'MOCK_DOCUMENT_PORTAL',
  'DOC-EXT-4002',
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
),
(
  'APP-INTEGRATION-DEMO-002',
  'Email',
  'Customer question',
  'Customers asked why bonus evidence is needed as well as payslips.',
  'Do both applicants need to upload bonus evidence?',
  'Clarify income evidence requirements.',
  now() - interval '3 days',
  'MOCK_CRM',
  'CRM-EXT-2003'
),
(
  'APP-INTEGRATION-DEMO-003',
  'Web chat',
  'Status question',
  'Customer asked when the valuation would be returned.',
  'Has the valuer sent the outcome yet?',
  'Notify customer when valuation is complete.',
  now() - interval '2 days',
  'MOCK_CRM',
  'CRM-EXT-3001'
),
(
  'APP-INTEGRATION-DEMO-004',
  'Web chat',
  'Customer question',
  'Customer asked why rental evidence was required for the investment property.',
  'What rental documents prove the income for this loan?',
  'Send rental evidence checklist.',
  now() - interval '4 days',
  'MOCK_CRM',
  'CRM-EXT-4001'
),
(
  'APP-INTEGRATION-DEMO-004',
  'Email',
  'Repeat contact',
  'Customer followed up because the document request still felt unclear.',
  'Can a lease agreement replace the rental statement?',
  'Ask customer operations to confirm acceptable evidence.',
  now() - interval '2 days',
  'MOCK_CRM',
  'CRM-EXT-4002'
);
