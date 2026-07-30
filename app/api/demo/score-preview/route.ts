import { NextResponse } from "next/server";
import { z } from "zod";

import { evaluateScoringEngine, type ScoreEngineInput } from "@/lib/scoring-engine";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";
import { scoringInputFromIntegratedSnapshot } from "@/lib/server/integrations/rules";
import { integratedDemoApplicationId } from "@/lib/server/integrations/types";

const previewSchema = z.object({
  coreApplicationComplete: z.boolean().optional(),
  identityKycComplete: z.boolean().optional(),
  incomeAndLiabilityEvidenceComplete: z.boolean().optional(),
  valuationStatus: z.enum(["Pending", "Booked", "Received", "Reviewed", "Not required"]).optional(),
  payoutStatementStatus: z.enum([
    "Required",
    "Requested",
    "Received",
    "Reviewed",
    "Missing",
    "Not applicable",
    "Rejected",
  ]).optional(),
  creditAssessmentComplete: z.boolean().optional(),
  settlementPreparationComplete: z.boolean().optional(),
  customerContactCount: z.number().int().min(0).max(20).optional(),
  unresolvedQuestionPresent: z.boolean().optional(),
  daysInCurrentStage: z.number().int().min(0).max(120).optional(),
  daysSinceLastCustomerActivity: z.number().int().min(0).max(120).optional(),
  highFrictionSupportNotePresent: z.boolean().optional(),
  unresolvedFollowUpCount: z.number().int().min(0).max(20).optional(),
});

function applyOverrides(input: ScoreEngineInput, overrides: z.infer<typeof previewSchema>) {
  const previewInput: ScoreEngineInput = {
    ...input,
    ...overrides,
    valuationStatus: overrides.valuationStatus ?? input.valuationStatus,
    mandatoryDocuments: input.mandatoryDocuments.map((document) =>
      document.documentType === "Payout statement"
        ? {
            ...document,
            status: overrides.payoutStatementStatus ?? document.status,
          }
        : document,
    ),
  };

  return previewInput;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const overrides = previewSchema.parse(body);
    const snapshot = await getIntegratedRepository().getIntegratedApplication(integratedDemoApplicationId);

    if (!snapshot) {
      return NextResponse.json(
        { error: `Application ${integratedDemoApplicationId} was not found.` },
        { status: 404 },
      );
    }

    const currentInput = scoringInputFromIntegratedSnapshot(snapshot);
    const previewInput = applyOverrides(currentInput, overrides);
    const current = evaluateScoringEngine(currentInput);
    const preview = evaluateScoringEngine(previewInput);

    return NextResponse.json({
      persistedCurrentState: {
        applicationId: snapshot.application.id,
        customerName: snapshot.application.customerName,
        readinessScore: current.readinessScore,
        readinessLabel: current.readinessLabel,
        frictionScore: current.frictionScore,
        frictionLabel: current.frictionLabel,
        operatingQueue: current.operatingQueue,
        operationalStatus: current.operationalStatus,
        recommendedAction: current.recommendedAction,
      },
      previewState: {
        readinessScore: preview.readinessScore,
        readinessLabel: preview.readinessLabel,
        frictionScore: preview.frictionScore,
        frictionLabel: preview.frictionLabel,
        operatingQueue: preview.operatingQueue,
        operationalStatus: preview.operationalStatus,
        recommendedAction: preview.recommendedAction,
      },
      readinessDelta: preview.readinessScore - current.readinessScore,
      frictionDelta: preview.frictionScore - current.frictionScore,
      queueDelta:
        preview.operatingQueue === current.operatingQueue
          ? "No queue change"
          : `${current.operatingQueue} -> ${preview.operatingQueue}`,
      readinessContributions: preview.readinessContributions,
      frictionContributions: preview.frictionContributions,
      rulesTriggered: preview.rulesTriggered,
      mattersNotEvaluated: preview.mattersNotEvaluated,
      currentInputs: currentInput,
      previewInputs: previewInput,
      persisted: false,
      safetyNote:
        "Readiness measures operational file completeness. Friction measures customer effort and abandonment risk. Public policy fit is evaluated separately and does not constitute a credit decision.",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "Invalid score preview input.",
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const message = error instanceof Error ? error.message : "Score preview failed.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
