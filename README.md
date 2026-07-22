# Direct Lending Copilot

Direct Lending Copilot is a standalone operating command centre for direct digital home lenders.

It is designed for lenders where customers apply online and are supported by customer and lending operations teams. In a direct digital journey, the lender needs a system to identify stuck customers, diagnose friction, detect evidence gaps, prioritise interventions, and trigger timely support.

The product prepares application-readiness and customer-support materials. It does not make credit decisions. Human review and lender policy validation are required.

## Target users

- Chief Customer Officer
- customer operations teams
- lending operations teams
- lending specialists
- product and CX teams
- retention and refinance teams

## Why this is different from Credit.ai

- This repo is a standalone direct-lending product.
- It is customer-team-first and does not model third-party submission workflows.
- It does not import or depend on Credit.ai or SME Lending Copilot code.
- It focuses on direct digital lender operations, customer friction, readiness, evidence gaps, interventions, and CX improvements.

## v0.2 scope

The v0.2 operating MVP includes:

- Applications Workbench with search, filters, saved views, sorting, SLA status, readiness, friction, and next-best actions
- Intervention Queue with action-based operating groups such as Rescue now, Document gaps, and Ready for lending review
- Upload Centre for manual create, CSV import, JSON import, preview, validation, row-level errors, and local import
- computed Metrics Dashboard from the current local application portfolio
- computed CX Insights from the current local application portfolio
- application detail workspace with overview, journey timeline, file readiness, documents and evidence, support intelligence, next-best actions, follow-up draft, CX themes, and file chat
- local persistent state using browser storage
- 50+ synthetic applications by default

## Product purpose

Direct Lending Copilot helps direct digital home-loan teams:

- identify stuck applications
- understand customer friction
- detect missing evidence and document gaps
- prioritise which files need human intervention now
- draft useful customer follow-ups
- surface recurring CX issues for product and operations teams

## Local setup

Requirements:

- Node.js 20+
- npm

Install:

```bash
npm install
```

Run locally:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Verification commands

```bash
npm run lint
npm run typecheck
npm run build
```

## Data model and demo data

- The default portfolio uses 50+ synthetic applications.
- Data covers refinance, purchase, first-home buyer, investor refinance, owner-occupied refinance, top-up, valuation pending, settlement preparation, and dormant files.
- Local changes persist in browser storage.
- Imports append into the local operating store without requiring a database.

## Upload formats

### CSV fields

`customer_name, applicant_type, loan_purpose, requested_amount, property_value, lvr, stage, days_in_stage, last_activity_date, owner_team, readiness_score, friction_score, missing_documents, support_notes, contact_count, valuation_status, primary_blocker, next_best_action`

### JSON shape

Provide either a single object or an array of objects using the same field names as the CSV headers above.

Sample CSV and JSON templates can be downloaded from Upload Centre.

## Metrics formulas

Examples used in the product:

- start-to-submit proxy = `(total applications - dormant applications) / total applications`
- assessment-ready rate = `assessment-ready applications / total applications`
- first-time-right document rate = `reviewed documents / (reviewed + received + rejected documents)`
- repeat contact rate = `applications with contact count >= 3 / total applications`
- average missing documents per application = `total missing documents / total applications`

Each metric card in the UI includes its own short explanation and formula details.

## AI mode

The app runs without API keys.

Optional environment variables:

- `OPENAI_API_KEY`
- `DIRECT_LENDING_AI_PROVIDER`
- `DIRECT_LENDING_AI_MODEL`

Default behaviour is deterministic, rules-assisted drafting for:

- next-best actions
- support-note intelligence
- follow-up drafts
- CX summaries
- file chat

## Limitations

- Data is synthetic and not production-grade.
- There is no real database or multi-user sync in v0.2.
- Imported files persist only in local browser storage.
- AI output is deterministic by default and remains human-review-first.
- No live lender integrations are implemented.
- No outbound communications are sent.
- The product stops before credit decisioning.

## Safety notes

- No real customer data is used.
- No real Unloan branding is used.
- No emails or SMS are sent.
- No live outbound communications are triggered.
- No credit approval or decline decisions are made.
- No secrets should be committed.

## Deployment notes

- The app runs locally without secrets.
- It can be deployed as a standard Next.js app.
- Review any future persistence, integrations, or live-model usage against the current safety constraints before expanding scope.
