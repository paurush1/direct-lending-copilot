import { createImportedApplication } from "@/lib/demo-data";
import type {
  ApplicationStage,
  ApplicantType,
  BaseApplication,
  ImportPreview,
  ImportPreviewRow,
  LoanPurpose,
  ManualApplicationInput,
  ValuationStatus,
} from "@/lib/types";
import { applicationStages, loanPurposes } from "@/lib/types";
import { slugify } from "@/lib/utils";

const requiredFields = [
  "customer_name",
  "applicant_type",
  "loan_purpose",
  "requested_amount",
  "property_value",
  "lvr",
  "stage",
  "days_in_stage",
  "last_activity_date",
  "owner_team",
  "valuation_status",
  "primary_blocker",
  "next_best_action",
] as const;

function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === "\"") {
      if (inQuotes && line[index + 1] === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  values.push(current.trim());
  return values;
}

function rowToRecord(headers: string[], row: string[]) {
  return headers.reduce<Record<string, string>>((record, header, index) => {
    record[header] = row[index] ?? "";
    return record;
  }, {});
}

function validateRecord(record: Record<string, string>) {
  const errors: string[] = [];

  for (const field of requiredFields) {
    if (!record[field]) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  if (record.stage && !applicationStages.includes(record.stage as ApplicationStage)) {
    errors.push("Invalid stage value");
  }

  if (record.loan_purpose && !loanPurposes.includes(record.loan_purpose as LoanPurpose)) {
    errors.push("Invalid loan purpose value");
  }

  if (
    record.applicant_type &&
    !["Single", "Joint"].includes(record.applicant_type)
  ) {
    errors.push("Applicant type must be Single or Joint");
  }

  if (record.last_activity_date && Number.isNaN(Date.parse(record.last_activity_date))) {
    errors.push("Last activity date must be YYYY-MM-DD");
  }

  for (const numericField of [
    "requested_amount",
    "property_value",
    "lvr",
    "days_in_stage",
    "readiness_score",
    "friction_score",
    "contact_count",
  ]) {
    if (record[numericField] && Number.isNaN(Number(record[numericField]))) {
      errors.push(`${numericField} must be numeric`);
    }
  }

  return errors;
}

function recordToInput(record: Record<string, string>): ManualApplicationInput {
  return {
    customerName: record.customer_name,
    applicantType: record.applicant_type as ApplicantType,
    loanPurpose: record.loan_purpose as LoanPurpose,
    requestedAmount: Number(record.requested_amount),
    propertyValue: Number(record.property_value),
    lvr: Number(record.lvr),
    stage: record.stage as ApplicationStage,
    daysInStage: Number(record.days_in_stage),
    lastActivityDate: record.last_activity_date,
    ownerTeam: record.owner_team,
    readinessScore: record.readiness_score ? Number(record.readiness_score) : undefined,
    frictionScore: record.friction_score ? Number(record.friction_score) : undefined,
    missingDocuments: record.missing_documents,
    supportNotes: record.support_notes,
    contactCount: record.contact_count ? Number(record.contact_count) : undefined,
    valuationStatus: record.valuation_status as ValuationStatus,
    primaryBlocker: record.primary_blocker,
    nextBestAction: record.next_best_action,
  };
}

export function previewCsvImport(content: string): ImportPreview {
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (!lines.length) {
    return { source: "Uploaded CSV", validApplications: [], rows: [] };
  }

  const headers = parseCsvLine(lines[0]).map((header) => slugify(header).replace(/-/g, "_"));
  const rows: ImportPreviewRow[] = [];
  const validApplications: BaseApplication[] = [];

  for (let index = 1; index < lines.length; index += 1) {
    const rowRecord = rowToRecord(headers, parseCsvLine(lines[index]));
    const errors = validateRecord(rowRecord);
    rows.push({
      rowNumber: index + 1,
      record: rowRecord,
      errors,
    });

    if (!errors.length) {
      validApplications.push(createImportedApplication(recordToInput(rowRecord), "Uploaded CSV"));
    }
  }

  return {
    source: "Uploaded CSV",
    validApplications,
    rows,
  };
}

export function previewJsonImport(content: string): ImportPreview {
  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch {
    return {
      source: "Uploaded JSON",
      validApplications: [],
      rows: [
        {
          rowNumber: 1,
          record: {},
          errors: ["JSON could not be parsed"],
        },
      ],
    };
  }

  const records = Array.isArray(parsed) ? parsed : [parsed];
  const rows: ImportPreviewRow[] = [];
  const validApplications: BaseApplication[] = [];

  records.forEach((record, index) => {
    const flatRecord = Object.entries(record as Record<string, unknown>).reduce<Record<string, string>>(
      (accumulator, [key, value]) => {
        accumulator[slugify(key).replace(/-/g, "_")] = `${value ?? ""}`;
        return accumulator;
      },
      {},
    );
    const errors = validateRecord(flatRecord);
    rows.push({
      rowNumber: index + 1,
      record: flatRecord,
      errors,
    });

    if (!errors.length) {
      validApplications.push(createImportedApplication(recordToInput(flatRecord), "Uploaded JSON"));
    }
  });

  return {
    source: "Uploaded JSON",
    validApplications,
    rows,
  };
}

export const sampleCsvTemplate = `customer_name,applicant_type,loan_purpose,requested_amount,property_value,lvr,stage,days_in_stage,last_activity_date,owner_team,readiness_score,friction_score,missing_documents,support_notes,contact_count,valuation_status,primary_blocker,next_best_action
Taylor Morgan,Single,Refinance,710000,1060000,67,Documents pending,4,2026-07-18,Refinance pod,52,61,"Latest payslips|Payout statement","Customer wants clearer refinance evidence guidance",3,Not required,Payslip and payout evidence is still missing,Send personalised document guidance`;

export const sampleJsonTemplate = JSON.stringify(
  [
    {
      customer_name: "Taylor Morgan",
      applicant_type: "Single",
      loan_purpose: "Refinance",
      requested_amount: 710000,
      property_value: 1060000,
      lvr: 67,
      stage: "Documents pending",
      days_in_stage: 4,
      last_activity_date: "2026-07-18",
      owner_team: "Refinance pod",
      readiness_score: 52,
      friction_score: 61,
      missing_documents: "Latest payslips|Payout statement",
      support_notes: "Customer wants clearer refinance evidence guidance",
      contact_count: 3,
      valuation_status: "Not required",
      primary_blocker: "Payslip and payout evidence is still missing",
      next_best_action: "Send personalised document guidance",
    },
  ],
  null,
  2,
);
