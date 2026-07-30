import { z } from "zod";

export const integrationEventSchema = z.discriminatedUnion("eventType", [
  z.object({
    eventType: z.literal("DOCUMENT_STATUS_CHANGED"),
    sourceSystem: z.string().min(1),
    sourceRecordId: z.string().min(1),
    applicationId: z.string().min(1),
    eventTimestamp: z.string().datetime(),
    payload: z.object({
      documentType: z.string().min(1),
      documentName: z.string().min(1),
      newStatus: z.enum([
        "Required",
        "Requested",
        "Received",
        "Reviewed",
        "Missing",
        "Not applicable",
        "Rejected",
      ]),
    }),
  }),
  z.object({
    eventType: z.literal("CRM_INTERACTION_ADDED"),
    sourceSystem: z.string().min(1),
    sourceRecordId: z.string().min(1),
    applicationId: z.string().min(1),
    eventTimestamp: z.string().datetime(),
    payload: z.object({
      channel: z.string().min(1),
      interactionType: z.string().min(1),
      summary: z.string().min(1),
      unresolvedQuestion: z.string().optional(),
      promisedAction: z.string().optional(),
    }),
  }),
  z.object({
    eventType: z.literal("LOS_STAGE_UPDATED"),
    sourceSystem: z.string().min(1),
    sourceRecordId: z.string().min(1),
    applicationId: z.string().min(1),
    eventTimestamp: z.string().datetime(),
    payload: z.object({
      lifecycleStage: z.string().min(1),
    }),
  }),
  z.object({
    eventType: z.literal("VALUATION_COMPLETED"),
    sourceSystem: z.string().min(1),
    sourceRecordId: z.string().min(1),
    applicationId: z.string().min(1),
    eventTimestamp: z.string().datetime(),
    payload: z.object({
      valuationStatus: z.string().min(1),
      estimatedPropertyValue: z.number().optional(),
    }),
  }),
]);

export type IntegrationEventBody = z.infer<typeof integrationEventSchema>;
