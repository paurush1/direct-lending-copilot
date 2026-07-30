import { NextResponse } from "next/server";
import { z } from "zod";

import {
  clearSyntheticLosApplications,
  getFoundationDatabaseProofContext,
  getFoundationApplications,
  getSyntheticLosApplicationCount,
  persistSyntheticLosBatchToFoundation,
} from "@/lib/server/foundation/repository";
import {
  generateSyntheticLosRecords,
  type SyntheticLosPortfolioSize,
  type SyntheticLosPreset,
  type SyntheticLosUpdateScenario,
} from "@/lib/server/data-hub/synthetic-los";

const requestSchema = z.object({
  portfolioSize: z.union([
    z.literal(5),
    z.literal(10),
    z.literal(15),
    z.literal(25),
    z.literal(50),
    z.literal(100),
  ]),
  preset: z.enum([
    "Balanced portfolio",
    "Document-heavy",
    "Customer-friction-heavy",
    "Valuation delays",
    "Review-ready portfolio",
    "Data-quality test",
  ]),
  seed: z.string().min(1).max(80),
  generationMode: z.enum([
    "replace_demo_portfolio",
    "add_new_applications",
    "update_existing_applications",
  ]).optional(),
  controlAction: z.enum([
    "restore_curated_demo",
    "archive_synthetic_batch",
    "delete_synthetic_batch",
    "reset_synthetic_workspace",
  ]).optional(),
  confirmation: z.string().optional(),
  updateScenario: z.enum([
    "New application batch",
    "Missing document received",
    "Document rejected",
    "Valuation completed",
    "Customer contacted again",
    "Unresolved question resolved",
    "Application stage advanced",
    "Application withdrawn",
    "document_received",
    "document_rejected",
    "valuation_completed",
    "customer_contact_added",
    "unresolved_question_resolved",
    "stage_advanced",
    "application_withdrawn",
  ]).optional(),
  advanced: z.object({
    purchaseRefinanceMix: z.number().min(0).max(1).optional(),
    ownerOccupiedInvestmentMix: z.number().min(0).max(1).optional(),
    singleJointMix: z.number().min(0).max(1).optional(),
    paygSelfEmployedMix: z.number().min(0).max(1).optional(),
    newExistingCustomerMix: z.number().min(0).max(1).optional(),
    dataQualityIssueRate: z.number().min(0).max(1).optional(),
  }).optional(),
});

function toUpdateScenario(
  generationMode: "replace_demo_portfolio" | "add_new_applications" | "update_existing_applications",
  requested: z.infer<typeof requestSchema>["updateScenario"],
) {
  const scenarioMap: Record<string, SyntheticLosUpdateScenario> = {
    document_received: "Missing document received",
    document_rejected: "Document rejected",
    valuation_completed: "Valuation completed",
    customer_contact_added: "Customer contacted again",
    unresolved_question_resolved: "Unresolved question resolved",
    stage_advanced: "Application stage advanced",
    application_withdrawn: "Application withdrawn",
  };

  if (generationMode === "update_existing_applications") {
    return requested && requested !== "New application batch"
      ? scenarioMap[requested] ?? (requested as SyntheticLosUpdateScenario)
      : "Missing document received";
  }

  return "New application batch";
}

export async function POST(request: Request) {
  try {
    const body = requestSchema.parse(await request.json());
    const beforeActiveSyntheticCount = await getSyntheticLosApplicationCount();

    if (body.controlAction) {
      if (body.controlAction === "delete_synthetic_batch" && body.confirmation !== "DELETE SYNTHETIC BATCH") {
        return NextResponse.json(
          { error: "Deletion requires confirmation: DELETE SYNTHETIC BATCH" },
          { status: 400 },
        );
      }

      if (body.controlAction === "archive_synthetic_batch") {
        const result = await clearSyntheticLosApplications({ action: "archive" });
        return NextResponse.json({ ...result, sourceSystem: "SYNTHETIC_LOS" });
      }

      if (body.controlAction === "delete_synthetic_batch" || body.controlAction === "reset_synthetic_workspace") {
        const result = await clearSyntheticLosApplications({ action: "delete" });
        return NextResponse.json({ ...result, sourceSystem: "SYNTHETIC_LOS" });
      }

      body.generationMode = "replace_demo_portfolio";
      body.portfolioSize = 15;
      body.preset = "Balanced portfolio";
      body.seed = "curated-demo-15";
    }

    const generationMode = body.generationMode ?? (
      body.updateScenario && body.updateScenario !== "New application batch"
        ? "update_existing_applications"
        : "replace_demo_portfolio"
    );
    const updateScenario = toUpdateScenario(generationMode, body.updateScenario);

    if (generationMode === "replace_demo_portfolio") {
      await clearSyntheticLosApplications({ action: "archive" });
    }

    const allExistingApplications = await getFoundationApplications();
    const syntheticExistingApplications = allExistingApplications.filter((application) =>
      application.sourceTag === "Synthetic LOS" || application.id.startsWith("synlos-"),
    );
    const existingApplications =
      generationMode === "update_existing_applications" ? syntheticExistingApplications : [];
    const generationSeed =
      generationMode === "add_new_applications"
        ? `${body.seed}-${Date.now()}`
        : body.seed;
    const generation = generateSyntheticLosRecords({
      portfolioSize: body.portfolioSize as SyntheticLosPortfolioSize,
      preset: body.preset as SyntheticLosPreset,
      seed: generationSeed,
      updateScenario: updateScenario as SyntheticLosUpdateScenario,
      existingApplications,
      advanced: body.advanced,
    });
    const rejected = generation.validationIssues.filter((issue) => issue.severity === "error");
    const validApplications = generation.applications.filter(
      (application) => !rejected.some((issue) => issue.sourceApplicationId === application.id),
    );
    const rawRows = generation.records.map((record) => ({
      ...record,
      data_environment: "synthetic",
      synthetic_dataset: body.preset,
      synthetic_seed: body.seed,
      generation_mode: generationMode,
    })) as unknown as Array<Record<string, unknown>>;
    const existingIds = new Set(existingApplications.map((application) => application.id));
    const created = validApplications.filter((application) => !existingIds.has(application.id)).length;
    const updated = validApplications.filter((application) => existingIds.has(application.id)).length;
    const commitResult = await persistSyntheticLosBatchToFoundation({
      applications: validApplications,
      records: generation.records,
      rawRows,
      scenario: body.preset,
      seed: generationSeed,
      targetSize: body.portfolioSize,
      generationMode,
    });
    const afterActiveSyntheticCount = commitResult.afterActiveSyntheticCount || await getSyntheticLosApplicationCount();
    const databaseProof = getFoundationDatabaseProofContext();

    return NextResponse.json({
      sourceSystem: generation.sourceSystem,
      sourceType: "Synthetic source",
      workspaceScope: "Demo workspace only",
      generationMode,
      dataset: body.preset,
      seed: body.seed,
      committed: commitResult.committed,
      ingestionRunId: commitResult.ingestionRunId,
      importBatchId: commitResult.importBatchId,
      rawRecordsInserted: commitResult.rawRecordsInserted,
      partiesCreated: commitResult.partiesCreated,
      documentsCreated: commitResult.documentsCreated,
      interactionsCreated: commitResult.interactionsCreated,
      databaseSchema: databaseProof.databaseSchema,
      supabaseProjectRef: databaseProof.supabaseProjectRef,
      syntheticBatch: {
        persisted: true,
        datasetId: commitResult.syntheticDatasetId,
        batchId: commitResult.syntheticBatchId,
      },
      recordsReceived: generation.records.length,
      importedSuccessfully: validApplications.length,
      importedWithWarnings: generation.validationIssues.filter((issue) => issue.severity === "warning").length,
      rejected: rejected.length,
      applicationsCreated: created,
      applicationsUpdated: updated,
      duplicatesIgnored: 0,
      dataQualityIssuesCreated: generation.validationIssues.length,
      beforeAfter: generation.beforeAfter,
      validationIssues: generation.validationIssues,
      normalizedEntityCounts: commitResult.normalizedEntityCounts,
      beforeActiveSyntheticCount,
      afterActiveSyntheticCount,
      applicationIds: validApplications.map((application) => application.id),
      viewUpdatedApplicationsHref: "/applications?updated=latest",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "Invalid synthetic LOS generation request.",
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Synthetic LOS generation failed.",
      },
      { status: 500 },
    );
  }
}
