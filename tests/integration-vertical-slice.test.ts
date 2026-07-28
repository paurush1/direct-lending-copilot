import { describe, expect, it, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { deriveApplication } from "@/lib/demo-data";
import { assertValidDemoToken } from "@/lib/server/env";
import { localIntegratedRepository } from "@/lib/server/integrations/local-repository";
import {
  applyEventToSnapshot,
  buildSourceEventRecord,
  createIntegratedDemoSeed,
} from "@/lib/server/integrations/processor";
import { integrationEventSchema } from "@/lib/server/integrations/schema";
import { integratedDemoApplicationId, type IntegrationEventInput } from "@/lib/server/integrations/types";
import { addDays } from "@/lib/utils";

const reviewedDocumentEvent: IntegrationEventInput = {
  eventType: "DOCUMENT_STATUS_CHANGED",
  sourceSystem: "MOCK_DOCUMENT_PORTAL",
  sourceRecordId: "DOC-EXT-1001-REVIEWED",
  applicationId: integratedDemoApplicationId,
  eventTimestamp: "2026-07-28T10:00:00.000Z",
  payload: {
    documentType: "Payout statement",
    documentName: "Current lender payout statement",
    newStatus: "Reviewed",
  },
};

beforeEach(async () => {
  process.env.DIRECT_LENDING_DATA_MODE = "local";
  process.env.DEMO_EVENT_TOKEN = "test-token";
  await localIntegratedRepository.resetIntegratedScenario();
});

describe("integration vertical slice", () => {
  it("adds days to date-only values", () => {
    expect(addDays("2026-07-28", 2)).toBe("2026-07-30");
  });

  it("adds days to full ISO timestamp values", () => {
    expect(addDays("2026-07-28T10:00:00.000Z", 2)).toBe("2026-07-30");
  });

  it("raises a controlled error for invalid date values", () => {
    expect(() => addDays("not-a-real-date", 2)).toThrow(
      "Invalid date value: not-a-real-date",
    );
    expect(() => addDays("2026-02-30", 2)).toThrow(
      "Invalid date value: 2026-02-30",
    );
  });

  it("validates supported source event schemas", () => {
    expect(integrationEventSchema.parse(reviewedDocumentEvent).eventType).toBe(
      "DOCUMENT_STATUS_CHANGED",
    );
    expect(() =>
      integrationEventSchema.parse({
        ...reviewedDocumentEvent,
        payload: {
          documentType: "Payout statement",
          documentName: "Current lender payout statement",
          newStatus: "Invisible",
        },
      }),
    ).toThrow();
  });

  it("rejects invalid demo event tokens", () => {
    expect(() => assertValidDemoToken("wrong-token")).toThrow("Invalid demo event token");
    expect(() => assertValidDemoToken("test-token")).not.toThrow();
  });

  it("processes a document reviewed event and recalculates operational state", () => {
    const seed = createIntegratedDemoSeed("2026-07-28T09:00:00.000Z");
    const processed = applyEventToSnapshot({
      snapshot: seed,
      event: reviewedDocumentEvent,
      sourceEventId: "event-1",
      now: "2026-07-28T10:00:00.000Z",
    });

    expect(processed.previousState.readinessScore).toBe(54);
    expect(processed.previousState.documentStatus).toBe("Missing");
    expect(processed.newState.documentStatus).toBe("Reviewed");
    expect(processed.newState.readinessScore).toBeGreaterThanOrEqual(80);
    expect(processed.newState.operationalStatus).toBe("Ready for review");
    expect(processed.newState.operatingQueue).toBe("Ready for lending review");
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-DOC-002" && rule.result === "met")).toBe(true);
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-READY-001" && rule.result === "met")).toBe(true);
    expect(processed.auditEvent.metadata?.creditDecisionMade).toBe(false);
  });

  it("maps an integrated source-event timestamp to a date-only last activity field", () => {
    const seed = createIntegratedDemoSeed("2026-07-28T09:00:00.000Z");
    const snapshotWithSourceEvent = {
      ...seed,
      sourceEvents: [
        buildSourceEventRecord(
          reviewedDocumentEvent,
          "2026-07-28T10:05:00.000Z",
          "event-1",
        ),
      ],
    };
    const application = mapIntegratedSnapshotToApplication(snapshotWithSourceEvent);

    expect(application.lastCustomerActivityDate).toBe("2026-07-28");
  });

  it("derives an integrated application after document review without throwing", () => {
    const seed = createIntegratedDemoSeed("2026-07-28T09:00:00.000Z");
    const sourceEvent = buildSourceEventRecord(
      reviewedDocumentEvent,
      "2026-07-28T10:05:00.000Z",
      "event-1",
    );
    const processed = applyEventToSnapshot({
      snapshot: seed,
      event: reviewedDocumentEvent,
      sourceEventId: sourceEvent.id,
      now: "2026-07-28T10:05:00.000Z",
    });
    const application = mapIntegratedSnapshotToApplication({
      application: processed.application,
      documents: processed.documents,
      interactions: processed.interactions,
      sourceEvents: [sourceEvent],
      policyEvaluations: processed.policyEvaluations,
      decisionTraces: [processed.decisionTrace],
      auditEvents: [processed.auditEvent],
    });

    expect(() => deriveApplication(application)).not.toThrow();

    const derived = deriveApplication(application);
    expect(derived.readiness.percentage).toBeGreaterThanOrEqual(80);
    expect(derived.operationalStatus).toBe("Ready for review");
    expect(derived.decisionTrace.calculatedResult.operatingQueue).toBe(
      "Ready for lending review",
    );
  });

  it("persists source event, trace, audit and returns before/after state in local fallback", async () => {
    const result = await localIntegratedRepository.processSourceEvent(reviewedDocumentEvent);
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(result.processingStatus).toBe("processed");
    expect(result.previousState.readinessScore).toBe(54);
    expect(result.newState.readinessScore).toBeGreaterThanOrEqual(80);
    expect(result.sourceEventId).toBeTruthy();
    expect(result.auditEventId).toBeTruthy();
    expect(snapshot?.sourceEvents).toHaveLength(1);
    expect(snapshot?.decisionTraces).toHaveLength(1);
    expect(snapshot?.auditEvents).toHaveLength(1);
  });

  it("is idempotent for duplicate source events", async () => {
    const first = await localIntegratedRepository.processSourceEvent(reviewedDocumentEvent);
    const duplicate = await localIntegratedRepository.processSourceEvent(reviewedDocumentEvent);
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(first.sourceEventId).toBe(duplicate.sourceEventId);
    expect(duplicate.processingStatus).toBe("already_processed");
    expect(snapshot?.sourceEvents).toHaveLength(1);
  });

  it("resets only the integrated demo scenario", async () => {
    await localIntegratedRepository.processSourceEvent(reviewedDocumentEvent);
    const reset = await localIntegratedRepository.resetIntegratedScenario();

    expect(reset.application.id).toBe(integratedDemoApplicationId);
    expect(reset.application.readinessScore).toBe(54);
    expect(reset.application.frictionScore).toBe(76);
    expect(reset.application.operatingQueue).toBe("Rescue now");
    expect(reset.sourceEvents).toHaveLength(0);
    expect(reset.auditEvents).toHaveLength(0);
  });

  it("reports local fallback without Supabase", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    const status = await localIntegratedRepository.getIntegrationStatus();

    expect(status.dataMode).toBe("local");
    expect(status.databaseHealth).toBe("not_configured");
    expect(status.supabaseConfigured).toBe(false);
  });

  it("does not reference server secret env names in client-facing source", () => {
    const checkedFiles = collectClientFiles(["app", "components", "lib"]).filter(
      (file) => !file.includes(`${join("app", "api")}`) && !file.includes(`${join("lib", "server")}`),
    );
    const clientSource = checkedFiles.map((file) => readFileSync(file, "utf8")).join("\n");

    expect(clientSource).not.toContain("SUPABASE_SECRET_KEY");
    expect(clientSource).not.toContain("DEMO_EVENT_TOKEN");
  });
});

function collectClientFiles(paths: string[]) {
  const files: string[] = [];

  for (const path of paths) {
    const absolutePath = join(process.cwd(), path);

    if (statSync(absolutePath).isDirectory()) {
      for (const child of readdirSync(absolutePath)) {
        files.push(...collectClientFiles([join(path, child)]));
      }
    } else if (absolutePath.endsWith(".ts") || absolutePath.endsWith(".tsx")) {
      files.push(absolutePath);
    }
  }

  return files;
}
