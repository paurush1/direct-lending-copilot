import { describe, expect, it } from "vitest";

import { seedApplications } from "@/lib/demo-data";
import {
  generateSyntheticLosRecords,
  mapSyntheticLosRecordToApplication,
  validateSyntheticLosRecord,
} from "@/lib/server/data-hub/synthetic-los";

describe("data hub simplification", () => {
  it("keeps the default curated demo portfolio compact", () => {
    expect(seedApplications.length).toBeGreaterThanOrEqual(12);
    expect(seedApplications.length).toBeLessThanOrEqual(15);
  });

  it("generates deterministic source-shaped Synthetic LOS records", () => {
    const first = generateSyntheticLosRecords({
      portfolioSize: 15,
      preset: "Balanced portfolio",
      seed: "deterministic-seed",
    });
    const second = generateSyntheticLosRecords({
      portfolioSize: 15,
      preset: "Balanced portfolio",
      seed: "deterministic-seed",
    });

    expect(first.sourceSystem).toBe("SYNTHETIC_LOS");
    expect(first.records).toEqual(second.records);
    expect(first.records).toHaveLength(15);
    expect(first.records[0]).toMatchObject({
      sourceApplicationId: expect.any(String),
      sourceCustomerIds: expect.any(Array),
      sourceTimestamps: expect.any(Object),
      applicationStatus: expect.any(String),
      applicants: expect.any(Array),
      loanRequest: expect.any(Object),
      property: expect.any(Object),
      employmentIncome: expect.any(Array),
      documentStatuses: expect.any(Array),
      customerActivitySignals: expect.any(Object),
    });
  });

  it("generates the exact requested replace-mode portfolio target", () => {
    const generation = generateSyntheticLosRecords({
      portfolioSize: 15,
      preset: "Balanced portfolio",
      seed: "pilot-demo-001",
    });

    expect(generation.records).toHaveLength(15);
    expect(generation.applications).toHaveLength(15);
    expect(new Set(generation.applications.map((application) => application.id)).size).toBe(15);
  });

  it("supports add mode through unique deterministic source identifiers per seed", () => {
    const first = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Balanced portfolio",
      seed: "pilot-demo-001-add-1",
    });
    const second = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Balanced portfolio",
      seed: "pilot-demo-001-add-2",
    });
    const combinedIds = [...first.applications, ...second.applications].map((application) => application.id);

    expect(new Set(combinedIds).size).toBe(combinedIds.length);
  });

  it("validates source schema before normalization", () => {
    const generation = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Balanced portfolio",
      seed: "schema-test",
    });
    const invalid = {
      ...generation.records[0]!,
      sourceApplicationId: "",
    };

    expect(validateSyntheticLosRecord(generation.records[0]!).valid).toBe(true);
    expect(validateSyntheticLosRecord(invalid).valid).toBe(false);
    expect(validateSyntheticLosRecord(invalid).errors).toContain("Missing sourceApplicationId.");
  });

  it("maps source-shaped LOS records into canonical applications for the existing import pathway", () => {
    const generation = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Document-heavy",
      seed: "normalization-test",
    });
    const application = mapSyntheticLosRecordToApplication(generation.records[0]!);

    expect(application.id).toBe(generation.records[0]!.sourceApplicationId);
    expect(application.sourceTag).toBe("Synthetic LOS");
    expect(application.customerProfile.customerName).toBe(generation.records[0]!.applicants[0]!.fullName);
    expect(application.documents.length).toBeGreaterThan(0);
  });

  it("updates existing applications by source identifier instead of creating duplicate IDs", () => {
    const existingApplications = seedApplications.slice(0, 3);
    const generation = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Balanced portfolio",
      seed: "update-test",
      updateScenario: "Missing document received",
      existingApplications,
    });

    expect(generation.beforeAfter[0]!.before).not.toBeNull();
    expect(generation.applications[0]!.id).toBe(seedApplications[0]!.id);
    expect(generation.beforeAfter[0]!.applicationId).toBe(seedApplications[0]!.id);
    expect(generation.applications).toHaveLength(existingApplications.length);
    expect(new Set(generation.applications.map((application) => application.id)).size).toBe(existingApplications.length);
  });

  it("stores separate source document statuses and customer activity signals for normalization", () => {
    const generation = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Customer-friction-heavy",
      seed: "normalized-records-test",
    });
    const record = generation.records[0]!;

    expect(record.documentStatuses.length).toBeGreaterThan(0);
    expect(record.documentStatuses.every((document) => document.documentName && document.status)).toBe(true);
    expect(record.customerActivitySignals.contactCount).toBeGreaterThanOrEqual(1);
    expect(record.sourceTimestamps.lastCustomerActivityAt).toContain("T");
  });

  it("creates data-quality warnings through the data-quality preset", () => {
    const generation = generateSyntheticLosRecords({
      portfolioSize: 10,
      preset: "Data-quality test",
      seed: "quality-test",
      advanced: {
        dataQualityIssueRate: 1,
      },
    });

    expect(generation.validationIssues.length).toBeGreaterThan(0);
    expect(generation.validationIssues.every((issue) => issue.severity === "warning")).toBe(true);
  });
});
