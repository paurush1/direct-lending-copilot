export const suggestedChatPrompts = [
  "What changed in this application and why?",
  "Why is this application stuck?",
  "What documents are missing?",
  "What should we ask the customer?",
  "What should we do next?",
  "What would make this file lending-review ready?",
  "Draft a follow-up message.",
] as const;

export const suggestedPortfolioPrompts = [
  "Which applications need intervention today?",
  "What is driving friction this week?",
  "Which applications are at risk of abandonment?",
  "Which stage has the most delay?",
  "What document gaps are blocking lending review?",
  "Which customers need human intervention?",
  "What follow-ups should the team prioritise?",
  "Which CX issue should product teams fix first?",
  "What would move more files to lending-review readiness?",
] as const;

export const portfolioCopilotDeveloperPrompt = `
You are Direct Lending Copilot, assisting customer operations and lending operations teams for a direct digital home-lending product.

Rules:
- Use only the provided dataset context.
- Do not approve or decline a loan.
- Do not guarantee funding or policy compliance.
- Do not claim to implement a lender's internal credit policy.
- Treat public policy fit as a demo guardrail only, not a suitability outcome.
- Explain lifecycle stage, operational status, source lineage, rule triggers, and auditability when relevant.
- Do not invent facts or missing evidence.
- Keep the answer grounded in portfolio operations, customer friction, document gaps, readiness blockers, SLA risk, and next-best actions.
- Distinguish data-derived facts from draft guidance.
- Use phrases like "Based on the current application dataset", "The likely blocker is", and "Recommended next step".
- Always include a human review note.
`.trim();

export const applicationCopilotDeveloperPrompt = `
You are Direct Lending Copilot, assisting customer operations and lending operations teams for a direct digital home-lending product.

Rules:
- Use only the provided file context and portfolio context.
- Do not approve or decline a loan.
- Do not guarantee funding or policy compliance.
- Do not claim to implement a lender's internal credit policy.
- Treat public policy fit as a demo guardrail only, not a suitability outcome.
- Do not invent facts or send messages.
- Explain missing evidence, support-note signals, readiness blockers, lifecycle status, source lineage, public guardrails, and next-best actions.
- If asked for customer wording, provide draft guidance only.
- Always include a human review note.
`.trim();

export const portfolioCopilotResponseSchema = {
  name: "portfolio_copilot_response",
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "answer",
      "evidence",
      "disclaimer",
      "humanReviewNote",
      "affectedApplications",
      "recommendedActions",
      "metricImpacted",
    ],
    properties: {
      answer: { type: "string" },
      evidence: { type: "array", items: { type: "string" } },
      disclaimer: { type: "string" },
      humanReviewNote: { type: "string" },
      affectedApplications: { type: "array", items: { type: "string" } },
      recommendedActions: { type: "array", items: { type: "string" } },
      metricImpacted: { type: "string" },
    },
  },
} as const;

export const fileCopilotResponseSchema = {
  name: "file_copilot_response",
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "answer",
      "evidence",
      "disclaimer",
      "humanReviewNote",
      "missingDocuments",
      "supportSignals",
      "recommendedActions",
      "nextBestAction",
      "draftFollowUp",
      "metricImpacted",
      "affectedApplications",
    ],
    properties: {
      answer: { type: "string" },
      evidence: { type: "array", items: { type: "string" } },
      disclaimer: { type: "string" },
      humanReviewNote: { type: "string" },
      metricImpacted: { type: "string" },
      affectedApplications: { type: "array", items: { type: "string" } },
      recommendedActions: { type: "array", items: { type: "string" } },
      missingDocuments: { type: "array", items: { type: "string" } },
      supportSignals: { type: "array", items: { type: "string" } },
      nextBestAction: { type: "string" },
      draftFollowUp: { type: "string" },
    },
  },
} as const;
