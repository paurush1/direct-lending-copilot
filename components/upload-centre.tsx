"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { DownloadButton } from "@/components/download-button";
import { EmptyState } from "@/components/empty-state";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { previewCsvImport, previewJsonImport, sampleCsvTemplate, sampleJsonTemplate } from "@/lib/import";
import type { ImportPreview, ManualApplicationInput } from "@/lib/types";
import { ui } from "@/lib/ui";

const emptyPreview: ImportPreview = { source: "Uploaded CSV", validApplications: [], rows: [] };

export function UploadCentrePage() {
  const { createApplication, importApplications, hydrated } = useApplicationStore();
  const [csvText, setCsvText] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [preview, setPreview] = useState<ImportPreview>(emptyPreview);
  const [message, setMessage] = useState("");
  const [manualInput, setManualInput] = useState<ManualApplicationInput>({
    customerName: "",
    applicantType: "Single",
    loanPurpose: "Refinance",
    requestedAmount: 650000,
    propertyValue: 900000,
    lvr: 72,
    stage: "Documents pending",
    daysInStage: 3,
    lastActivityDate: "2026-07-20",
    ownerTeam: "Direct lending operations",
    valuationStatus: "Not required",
    primaryBlocker: "Latest payslips and payout statement are still missing.",
    nextBestAction: "Explain the missing evidence and request upload.",
    missingDocuments: "Latest payslips|Payout statement",
    supportNotes: "Customer wants clearer document guidance.",
    contactCount: 1,
  });

  if (!hydrated) {
    return <LoadingPanel label="Loading upload centre..." />;
  }

  async function handleCsvFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    setCsvText(text);
    setPreview(previewCsvImport(text));
  }

  async function handleJsonFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    setJsonText(text);
    setPreview(previewJsonImport(text));
  }

  async function importPreview() {
    if (!preview.validApplications.length) {
      setMessage("No valid records are ready to import yet.");
      return;
    }

    try {
      await importApplications(
        preview.validApplications,
        preview.source,
        preview.rows.filter((row) => row.errors.length === 0).map((row) => row.record),
      );
      setMessage(`${preview.validApplications.length} application(s) persisted to Supabase and refreshed in the workspace.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Supabase import failed.");
      return;
    }

    setPreview(emptyPreview);
    setCsvText("");
    setJsonText("");
  }

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Upload Centre"
        title="Bring new applications into the Supabase operating store"
        description="Create a file manually, upload CSV or JSON, preview parsed rows, validate required fields, and persist valid records into normalized Supabase tables with raw-source retention."
      >
        <div className="flex flex-wrap gap-3">
          <DownloadButton value={sampleCsvTemplate} filename="direct-lending-sample.csv" label="Download sample CSV" />
          <DownloadButton value={sampleJsonTemplate} filename="direct-lending-sample.json" label="Download sample JSON" />
          <StatusPill label="Supabase-backed import" tone="green" />
        </div>
        {message ? (
          <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {message}
          </p>
        ) : null}
      </SectionCard>

      <SectionCard
        eyebrow="Manual create"
        title="Create a new synthetic application"
        description="Add one application directly into the operating workspace."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Customer name">
            <input value={manualInput.customerName} onChange={(event) => setManualInput((current) => ({ ...current, customerName: event.target.value }))} className="input" />
          </Field>
          <Field label="Applicant type">
            <select value={manualInput.applicantType} onChange={(event) => setManualInput((current) => ({ ...current, applicantType: event.target.value as ManualApplicationInput["applicantType"] }))} className="input">
              <option>Single</option>
              <option>Joint</option>
            </select>
          </Field>
          <Field label="Loan purpose">
            <select value={manualInput.loanPurpose} onChange={(event) => setManualInput((current) => ({ ...current, loanPurpose: event.target.value as ManualApplicationInput["loanPurpose"] }))} className="input">
              <option>Refinance</option>
              <option>Purchase</option>
              <option>First-home buyer</option>
              <option>Investment refinance</option>
              <option>Owner-occupied refinance</option>
              <option>Top-up</option>
            </select>
          </Field>
          <Field label="Requested amount">
            <input type="number" value={manualInput.requestedAmount} onChange={(event) => setManualInput((current) => ({ ...current, requestedAmount: Number(event.target.value) }))} className="input" />
          </Field>
          <Field label="Property value">
            <input type="number" value={manualInput.propertyValue} onChange={(event) => setManualInput((current) => ({ ...current, propertyValue: Number(event.target.value) }))} className="input" />
          </Field>
          <Field label="LVR">
            <input type="number" value={manualInput.lvr} onChange={(event) => setManualInput((current) => ({ ...current, lvr: Number(event.target.value) }))} className="input" />
          </Field>
          <Field label="Stage">
            <select value={manualInput.stage} onChange={(event) => setManualInput((current) => ({ ...current, stage: event.target.value as ManualApplicationInput["stage"] }))} className="input">
              <option>Started</option>
              <option>In progress</option>
              <option>Documents pending</option>
              <option>Customer action required</option>
              <option>Lending specialist review</option>
              <option>Valuation pending</option>
              <option>Assessment ready</option>
              <option>Settlement preparation</option>
              <option>Settled</option>
              <option>Dormant / abandoned</option>
            </select>
          </Field>
          <Field label="Days in stage">
            <input type="number" value={manualInput.daysInStage} onChange={(event) => setManualInput((current) => ({ ...current, daysInStage: Number(event.target.value) }))} className="input" />
          </Field>
          <Field label="Last activity date">
            <input type="date" value={manualInput.lastActivityDate} onChange={(event) => setManualInput((current) => ({ ...current, lastActivityDate: event.target.value }))} className="input" />
          </Field>
          <Field label="Owner/team">
            <input value={manualInput.ownerTeam} onChange={(event) => setManualInput((current) => ({ ...current, ownerTeam: event.target.value }))} className="input" />
          </Field>
          <Field label="Valuation status">
            <select value={manualInput.valuationStatus} onChange={(event) => setManualInput((current) => ({ ...current, valuationStatus: event.target.value as ManualApplicationInput["valuationStatus"] }))} className="input">
              <option>Not required</option>
              <option>Pending</option>
              <option>Booked</option>
              <option>Received</option>
              <option>Reviewed</option>
            </select>
          </Field>
          <Field label="Contact count">
            <input type="number" value={manualInput.contactCount ?? 1} onChange={(event) => setManualInput((current) => ({ ...current, contactCount: Number(event.target.value) }))} className="input" />
          </Field>
          <Field label="Missing documents (use |)">
            <input value={manualInput.missingDocuments ?? ""} onChange={(event) => setManualInput((current) => ({ ...current, missingDocuments: event.target.value }))} className="input" />
          </Field>
          <Field label="Primary blocker">
            <input value={manualInput.primaryBlocker} onChange={(event) => setManualInput((current) => ({ ...current, primaryBlocker: event.target.value }))} className="input" />
          </Field>
          <Field label="Support concern">
            <input value={manualInput.supportNotes ?? ""} onChange={(event) => setManualInput((current) => ({ ...current, supportNotes: event.target.value }))} className="input" />
          </Field>
          <Field label="Next-best action">
            <input value={manualInput.nextBestAction} onChange={(event) => setManualInput((current) => ({ ...current, nextBestAction: event.target.value }))} className="input" />
          </Field>
        </div>
        <button
          type="button"
          onClick={() => {
            void createApplication(manualInput)
              .then(() => setMessage(`Application for ${manualInput.customerName} persisted to Supabase.`))
              .catch((error: unknown) =>
                setMessage(error instanceof Error ? error.message : "Supabase manual import failed."),
              );
          }}
          className={`mt-5 ${ui.buttonPrimary}`}
        >
          Create application
        </button>
      </SectionCard>

      <div className="grid gap-8 xl:grid-cols-2">
        <SectionCard
          eyebrow="CSV import"
          title="Paste or upload CSV"
          description="Preview each row, validate required fields, and import only valid records."
        >
          <label className={ui.buttonSecondary}>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
            Upload CSV file
          </label>
          <textarea value={csvText} onChange={(event) => { setCsvText(event.target.value); setPreview(previewCsvImport(event.target.value)); }} rows={12} className="mt-4 w-full rounded-[1.5rem] border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700" placeholder="Paste CSV rows here" />
        </SectionCard>

        <SectionCard
          eyebrow="JSON import"
          title="Paste or upload JSON"
          description="Use an array of application rows or a single row object using the sample schema."
        >
          <label className={ui.buttonSecondary}>
            <input type="file" accept=".json,application/json" onChange={handleJsonFile} className="hidden" />
            Upload JSON file
          </label>
          <textarea value={jsonText} onChange={(event) => { setJsonText(event.target.value); setPreview(previewJsonImport(event.target.value)); }} rows={12} className="mt-4 w-full rounded-[1.5rem] border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700" placeholder="Paste JSON here" />
        </SectionCard>
      </div>

      <SectionCard
        eyebrow="Preview"
        title="Import preview"
        description="Row-level validation is shown before records are persisted into normalized Supabase tables."
      >
        {preview.rows.length === 0 ? (
          <EmptyState
            title="No import preview yet"
            description="Paste CSV or JSON, or upload a file, to preview valid and invalid rows before import."
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill label={preview.source} tone="blue" />
              <StatusPill label={`${preview.validApplications.length} valid`} tone="green" />
              <StatusPill label={`${preview.rows.filter((row) => row.errors.length).length} with errors`} tone={preview.rows.some((row) => row.errors.length) ? "amber" : "white"} />
              <button type="button" onClick={importPreview} className={ui.buttonPrimary}>
                Import valid records
              </button>
            </div>
            <div className={`mt-6 ${ui.tableShell}`}>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className={ui.tableHead}>
                    <tr>
                      <th className="px-4 py-3 font-semibold">Row</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Stage</th>
                      <th className="px-4 py-3 font-semibold">Owner</th>
                      <th className="px-4 py-3 font-semibold">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {preview.rows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.record.customer_name}`} className={ui.tableRow}>
                        <td className="px-4 py-4">{row.rowNumber}</td>
                        <td className="px-4 py-4">{row.record.customer_name || "—"}</td>
                        <td className="px-4 py-4">{row.record.stage || "—"}</td>
                        <td className="px-4 py-4">{row.record.owner_team || "—"}</td>
                        <td className="px-4 py-4 text-slate-700">
                          {row.errors.length ? row.errors.join("; ") : "No errors"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-2">
      <span className="text-sm font-medium text-slate-800">{label}</span>
      {children}
    </label>
  );
}
