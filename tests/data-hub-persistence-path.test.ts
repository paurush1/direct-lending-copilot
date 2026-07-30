import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as importApplications } from "@/app/api/imports/route";
import { GET as getApplications } from "@/app/api/integrations/applications/route";
import { GET as getIntegrationStatus } from "@/app/api/integrations/status/route";
import { POST as generateSyntheticLos } from "@/app/api/data/synthetic-los/route";
import { POST as sendAdminSourcePayload } from "@/app/api/admin/source-payload/route";

const repository = vi.hoisted(() => ({
  clearSyntheticLosApplications: vi.fn(),
  getFoundationApplications: vi.fn(),
  getFoundationDashboardMetrics: vi.fn(),
  getFoundationDatabaseProofContext: vi.fn(),
  getFoundationImportHistory: vi.fn(),
  getFoundationOperationalCounts: vi.fn(),
  getSyntheticLosApplicationCount: vi.fn(),
  persistApplicationsToFoundation: vi.fn(),
  persistSyntheticLosBatchToFoundation: vi.fn(),
}));

vi.mock("@/lib/server/foundation/repository", () => repository);

function jsonRequest(payload: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

function adminJsonRequest(payload: unknown, token = "test-demo-token") {
  return jsonRequest(payload, { "x-demo-token": token });
}

describe("Data Hub Supabase persistence path", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.DEMO_EVENT_TOKEN = "test-demo-token";
    repository.clearSyntheticLosApplications.mockResolvedValue({
      affectedApplications: 0,
      beforeActiveSyntheticCount: 0,
      afterActiveSyntheticCount: 0,
      action: "archived",
    });
    repository.getFoundationApplications.mockResolvedValue([]);
    repository.getFoundationDashboardMetrics.mockResolvedValue({ applications: 0 });
    repository.getFoundationDatabaseProofContext.mockReturnValue({
      databaseSchema: "platform, ingestion, core, lineage, audit via public foundation RPCs",
      supabaseProjectRef: "abcd...wxyz",
    });
    repository.getFoundationImportHistory.mockResolvedValue([]);
    repository.getFoundationOperationalCounts.mockResolvedValue({
      applications: 0,
      documents: 0,
      customerInteractions: 0,
      sourceEvents: 0,
      auditEvents: 0,
    });
    repository.getSyntheticLosApplicationCount.mockResolvedValue(0);
    repository.persistApplicationsToFoundation.mockResolvedValue({
      importBatchId: "batch-1",
      ingestionRunId: "run-1",
      committed: true,
      importedApplicationIds: ["manual-1"],
      rowCount: 1,
      validRowCount: 1,
      rawRecordsInserted: 1,
      databaseSchema: "platform, ingestion, core, lineage, audit via public foundation RPCs",
      supabaseProjectRef: "abcd...wxyz",
    });
    repository.persistSyntheticLosBatchToFoundation.mockResolvedValue({
      committed: true,
      ingestionRunId: "run-synthetic-1",
      importBatchId: "batch-synthetic-1",
      rawRecordsInserted: 5,
      applicationsPersisted: 5,
      partiesCreated: 5,
      documentsCreated: 25,
      interactionsCreated: 15,
      normalizedEntityCounts: {
        documents: 25,
        interactions: 15,
      },
      syntheticDatasetId: "dataset-1",
      syntheticBatchId: "batch-metadata-1",
      afterActiveSyntheticCount: 5,
    });
  });

  it("rejects Admin Source configuration JSON payloads without the demo token", async () => {
    const response = await sendAdminSourcePayload(jsonRequest({
      payload: {
        customer_name: "API Demo Taylor Chen",
      },
    }));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(repository.persistApplicationsToFoundation).not.toHaveBeenCalled();
    expect(body).toEqual({
      committed: false,
      error: "Invalid demo event token.",
    });
  });

  it("returns database proof only after generated LOS data commits raw and normalized records", async () => {
    const response = await generateSyntheticLos(jsonRequest({
      portfolioSize: 5,
      preset: "Balanced portfolio",
      seed: "persistence-proof",
      generationMode: "replace_demo_portfolio",
    }));
    const body = await response.json();
    const [commitInput] = repository.persistSyntheticLosBatchToFoundation.mock.calls[0]!;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      committed: true,
      ingestionRunId: "run-synthetic-1",
      importBatchId: "batch-synthetic-1",
      rawRecordsInserted: 5,
      applicationsCreated: 5,
      applicationsUpdated: 0,
      partiesCreated: 5,
      documentsCreated: 25,
      interactionsCreated: 15,
      databaseSchema: "platform, ingestion, core, lineage, audit via public foundation RPCs",
      supabaseProjectRef: "abcd...wxyz",
    });
    expect(commitInput.applications).toHaveLength(5);
    expect(commitInput.records).toHaveLength(5);
    expect(commitInput.rawRows).toHaveLength(5);
    expect(commitInput.rawRows[0]).toMatchObject({
      data_environment: "synthetic",
      synthetic_dataset: "Balanced portfolio",
      synthetic_seed: "persistence-proof",
      generation_mode: "replace_demo_portfolio",
    });
  });

  it("does not display a successful ingestion result when the Supabase transaction fails", async () => {
    repository.persistSyntheticLosBatchToFoundation.mockRejectedValueOnce(
      new Error("Supabase transaction rolled back: schema mismatch"),
    );

    const response = await generateSyntheticLos(jsonRequest({
      portfolioSize: 5,
      preset: "Balanced portfolio",
      seed: "failed-transaction",
      generationMode: "replace_demo_portfolio",
    }));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: "Supabase transaction rolled back: schema mismatch",
    });
  });

  it("persists CSV or manual application imports through the committed Supabase repository result", async () => {
    const response = await importApplications(jsonRequest({
      source: "Manual entry",
      applications: [{ id: "manual-1" }],
      rawRows: [{ id: "manual-1" }],
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(repository.persistApplicationsToFoundation).toHaveBeenCalledWith({
      source: "Manual entry",
      applications: [{ id: "manual-1" }],
      rawRows: [{ id: "manual-1" }],
    });
    expect(body).toMatchObject({
      persisted: true,
      committed: true,
      ingestionRunId: "run-1",
      rawRecordsInserted: 1,
    });
  });

  it("does not expose a successful local fallback for failed CSV or manual imports", async () => {
    repository.persistApplicationsToFoundation.mockRejectedValueOnce(new Error("Supabase insert failed"));

    const response = await importApplications(jsonRequest({
      source: "Uploaded JSON",
      applications: [{ id: "file-1" }],
      rawRows: [{ id: "file-1" }],
    }));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: "Supabase insert failed",
      persisted: false,
    });
  });

  it("serves Applications Workbench records from the Supabase foundation repository", async () => {
    repository.getFoundationApplications.mockResolvedValueOnce([
      { id: "app-from-supabase", sourceTag: "Synthetic LOS" },
    ]);

    const response = await getApplications();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      source: "supabase_normalized_foundation",
      snapshots: [],
      applications: [{ id: "app-from-supabase", sourceTag: "Synthetic LOS" }],
    });
  });

  it("returns a visible project or schema mismatch error instead of falling back locally", async () => {
    repository.getFoundationApplications.mockRejectedValueOnce(new Error("relation core.applications does not exist"));

    const response = await getApplications();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      source: "supabase_normalized_foundation",
      snapshots: [],
      applications: [],
      error: "relation core.applications does not exist",
    });
  });

  it("reports integration status from normalized Supabase counts", async () => {
    repository.getFoundationDashboardMetrics.mockResolvedValueOnce({ applications: 3, document_gaps: 7 });
    repository.getFoundationOperationalCounts.mockResolvedValueOnce({
      applications: 3,
      documents: 18,
      customerInteractions: 9,
      sourceEvents: 3,
      auditEvents: 6,
    });

    const response = await getIntegrationStatus();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      databaseHealth: "healthy",
      source: "supabase_normalized_foundation",
      counts: {
        applications: 3,
        documents: 18,
        customerInteractions: 9,
        sourceEvents: 3,
        auditEvents: 6,
      },
    });
  });

  it("commits Admin Source configuration JSON payloads through the normalized Supabase path", async () => {
    const rawPayload = {
      customer_name: "API Demo Taylor Chen",
      applicant_type: "Single",
      loan_purpose: "Refinance",
      requested_amount: 685000,
      property_value: 950000,
      lvr: 72,
      stage: "Assessment ready",
      days_in_stage: 1,
      last_activity_date: "2026-07-30",
      owner_team: "Direct lending operations",
      readiness_score: 84,
      friction_score: 28,
      missing_documents: "",
      support_notes: "API payload confirms final payslip and payout statement received.",
      contact_count: 2,
      valuation_status: "Reviewed",
      primary_blocker: "No current blocker",
      next_best_action: "Move file to lending review handoff",
    };

    repository.getFoundationApplications
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "api-demo-taylor-chen" }]);
    repository.persistApplicationsToFoundation.mockResolvedValueOnce({
      importBatchId: "batch-api-1",
      ingestionRunId: "run-api-1",
      committed: true,
      importedApplicationIds: ["api-demo-taylor-chen"],
      rowCount: 1,
      validRowCount: 1,
      rawRecordsInserted: 1,
      databaseSchema: "platform, ingestion, core, lineage, audit via public foundation RPCs",
      supabaseProjectRef: "abcd...wxyz",
    });

    const response = await sendAdminSourcePayload(adminJsonRequest({ payload: rawPayload }));
    const body = await response.json();
    const [commitInput] = repository.persistApplicationsToFoundation.mock.calls[0]!;

    expect(response.status).toBe(200);
    expect(commitInput.source).toBe("Uploaded JSON");
    expect(commitInput.rawRows).toEqual([rawPayload]);
    expect(commitInput.applications).toHaveLength(1);
    expect(body).toMatchObject({
      committed: true,
      sourceSystem: "ADMIN_JSON_PAYLOAD",
      canonicalSource: "Uploaded JSON",
      ingestionRunId: "run-api-1",
      rawRecordsInserted: 1,
      applicationsPersisted: 1,
      applicationsCreated: 1,
      applicationsUpdated: 0,
      readBackApplicationIds: ["api-demo-taylor-chen"],
      visibleInWorkbench: true,
    });
  });

  it("rejects invalid Admin JSON payload rows before attempting Supabase persistence", async () => {
    const response = await sendAdminSourcePayload(adminJsonRequest({
      payload: {
        customer_name: "Incomplete API payload",
      },
    }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(repository.persistApplicationsToFoundation).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      committed: false,
      recordsReceived: 1,
      validApplications: 0,
    });
    expect(body.validationIssues).toContain("Row 1: Missing required field: applicant_type");
  });

  it("does not display success when Admin JSON payload persistence fails", async () => {
    repository.getFoundationApplications.mockResolvedValueOnce([]);
    repository.persistApplicationsToFoundation.mockRejectedValueOnce(
      new Error("Supabase transaction rolled back"),
    );

    const response = await sendAdminSourcePayload(adminJsonRequest({
      payload: {
        customer_name: "API Demo Taylor Chen",
        applicant_type: "Single",
        loan_purpose: "Refinance",
        requested_amount: 685000,
        property_value: 950000,
        lvr: 72,
        stage: "Assessment ready",
        days_in_stage: 1,
        last_activity_date: "2026-07-30",
        owner_team: "Direct lending operations",
        readiness_score: 84,
        friction_score: 28,
        missing_documents: "",
        support_notes: "API payload confirms final payslip and payout statement received.",
        contact_count: 2,
        valuation_status: "Reviewed",
        primary_blocker: "No current blocker",
        next_best_action: "Move file to lending review handoff",
      },
    }));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      committed: false,
      sourceSystem: "ADMIN_JSON_PAYLOAD",
      error: "Supabase transaction rolled back",
    });
  });
});
