"use client";

import { useState, useTransition } from "react";

import { SectionCard } from "@/components/section-card";
import type {
  ProductCatalogueSyncRun,
  ProductCatalogueViewRow,
} from "@/lib/product-catalogue/types";
import { ui } from "@/lib/ui";
import { cn, formatDate } from "@/lib/utils";

interface ProductCataloguePageProps {
  initialRows: ProductCatalogueViewRow[];
  initialSyncRuns: ProductCatalogueSyncRun[];
  initialSourceFindings: {
    cbaPublicProductsApiCheckedAt?: string;
    unloanReturnedByCbaApi: boolean;
    unloanFinding: string;
  };
}

export function ProductCataloguePage({
  initialRows,
  initialSyncRuns,
  initialSourceFindings,
}: ProductCataloguePageProps) {
  const [rows, setRows] = useState(initialRows);
  const [syncRuns, setSyncRuns] = useState(initialSyncRuns);
  const [sourceFindings, setSourceFindings] = useState(initialSourceFindings);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function refreshCatalogue() {
    setError(null);
    startTransition(async () => {
      const response = await fetch("/api/products/refresh", { method: "POST" });
      const payload = (await response.json()) as {
        rows?: ProductCatalogueViewRow[];
        runs?: ProductCatalogueSyncRun[];
        sourceFindings?: ProductCataloguePageProps["initialSourceFindings"];
      };

      if (!response.ok || !payload.rows) {
        setError("Product catalogue refresh failed. Check the latest sync run details.");
        return;
      }

      setRows(payload.rows);
      setSyncRuns((payload.runs ?? []).concat(syncRuns).slice(0, 8));

      if (payload.sourceFindings) {
        setSourceFindings(payload.sourceFindings);
      }
    });
  }

  const staleRows = rows.filter((row) => row.isStale);
  const currentRates = rows.flatMap((row) => row.currentRates);

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Product catalogue"
        title="Versioned lender-product catalogue"
        description="Public product information is ingested, versioned and linked to applications without producing any credit approval or decline."
      >
        <div className="grid gap-3 lg:grid-cols-4">
          <SummaryMetric label="Products" value={new Set(rows.map((row) => row.product.id)).size} />
          <SummaryMetric label="Variants" value={rows.length} />
          <SummaryMetric label="Current rates" value={currentRates.length} />
          <SummaryMetric label="Stale sources" value={staleRows.length} warning={staleRows.length > 0} />
        </div>

        <div className="mt-5 rounded-[1.5rem] border border-slate-300 bg-slate-50 p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-950">Source finding</p>
              <p className="mt-1 text-sm leading-6 text-slate-700">{sourceFindings.unloanFinding}</p>
              {sourceFindings.cbaPublicProductsApiCheckedAt ? (
                <p className="mt-1 text-xs text-slate-600">
                  CommBank public Products API checked {formatDate(sourceFindings.cbaPublicProductsApiCheckedAt.slice(0, 10))}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              className={cn(ui.buttonPrimary, isPending ? "is-disabled" : "")}
              disabled={isPending}
              onClick={refreshCatalogue}
            >
              {isPending ? "Refreshing..." : "Refresh product catalogue"}
            </button>
          </div>
          {error ? (
            <p className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900">
              {error}
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Catalogue records"
        title="Products, variants and current public facts"
        description="Rates and terms are effective-dated. Source badges distinguish live API data from reviewed published product information."
      >
        <div className="space-y-4">
          {rows.map((row) => (
            <article
              key={row.variant.id}
              className="rounded-[1.75rem] border border-slate-300 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div>
                  <div className="flex flex-wrap gap-2">
                    <SourceBadge source={row.product.sourceSystem} label={row.product.sourceLabel} />
                    {row.isStale ? <span className={ui.badgeWarning}>Stale data</span> : <span className={ui.badgeSuccess}>Current source</span>}
                  </div>
                  <h3 className="mt-3 text-xl font-semibold text-slate-950">
                    {row.brand.name} · {row.product.name}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-slate-700">
                    {row.lender.name} · {row.variant.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Last refresh {formatDate(row.product.lastRefreshAt.slice(0, 10))} · Effective{" "}
                    {formatDate((row.currentRates[0]?.effectiveFrom ?? row.product.lastRefreshAt).slice(0, 10))}
                  </p>
                </div>
                <div className="grid min-w-[280px] gap-2 sm:grid-cols-2">
                  {row.currentRates.map((rate) => (
                    <div key={rate.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">
                        {rate.rateType}
                      </p>
                      <p className="mt-2 text-2xl font-semibold text-slate-950">
                        {formatRate(rate.rateValue)}
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        Comparison {rate.comparisonRate ? formatRate(rate.comparisonRate) : "not supplied"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 xl:grid-cols-3">
                <FactPanel title="Fees" items={row.fees.map((fee) => `${fee.name}: ${fee.amount === 0 ? "$0" : fee.amount ? `$${fee.amount}` : "amount not supplied"}`)} />
                <FactPanel title="Features" items={row.features.map((feature) => feature.description)} />
                <FactPanel title="Loan limits" items={row.limits.map(formatLimit)} />
                <FactPanel title="Public eligibility" items={row.eligibilityCriteria.map((criterion) => criterion.description)} />
                <FactPanel title="Documents" items={row.documents.map((document) => document.documentName)} />
                <FactPanel title="History" items={row.changes.slice(0, 4).map((change) => change.summary)} />
              </div>

              {row.applicationSelections.length > 0 ? (
                <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950">
                  Linked application version:{" "}
                  {row.applicationSelections.map((selection) => selection.applicationId).join(", ")}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Sync history"
        title="Product-source refresh runs"
        description="Successful, partial and failed sync runs are retained for operating visibility."
      >
        <div className={ui.tableShell}>
          <table className="min-w-full text-left text-sm">
            <thead className={ui.tableHead}>
              <tr>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Records</th>
                <th className="px-4 py-3">Changed</th>
                <th className="px-4 py-3">Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {syncRuns.map((run) => (
                <tr key={run.id} className={ui.tableRow}>
                  <td className="px-4 py-3 font-semibold text-slate-950">{run.sourceSystem}</td>
                  <td className="px-4 py-3">{run.status}</td>
                  <td className="px-4 py-3">{run.recordsRetrieved}</td>
                  <td className="px-4 py-3">{run.recordsChanged}</td>
                  <td className="px-4 py-3">{formatDate(run.completedAt.slice(0, 10))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

function SummaryMetric({ label, value, warning = false }: { label: string; value: number; warning?: boolean }) {
  return (
    <div className="rounded-[1.35rem] border border-slate-300 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">{label}</p>
      <p className={cn("mt-2 text-3xl font-semibold", warning ? "text-amber-900" : "text-slate-950")}>
        {value}
      </p>
    </div>
  );
}

function SourceBadge({ source, label }: { source: string; label: string }) {
  const isApi = source === "CBA_PUBLIC_PRODUCTS_API";

  return (
    <span className={isApi ? ui.badgeNeutral : ui.badgeSuccess}>
      {isApi ? "CommBank public Products API" : label}
    </span>
  );
}

function FactPanel({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <div className="mt-3 space-y-2">
        {(items.length > 0 ? items : ["Not supplied by current source."]).slice(0, 5).map((item, index) => (
          <p key={`${title}-${index}-${item}`} className="text-sm leading-6 text-slate-700">
            {item}
          </p>
        ))}
      </div>
    </div>
  );
}

function formatRate(value: number) {
  return `${(value * 100).toFixed(2)}%`;
}

function formatLimit(limit: ProductCatalogueViewRow["limits"][number]) {
  const amountRange = [
    limit.minimumLoanAmount ? `min $${limit.minimumLoanAmount.toLocaleString()}` : undefined,
    limit.maximumLoanAmount ? `max $${limit.maximumLoanAmount.toLocaleString()}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  const lvrRange = [
    limit.minimumLvr !== undefined ? `min LVR ${(limit.minimumLvr * 100).toFixed(0)}%` : undefined,
    limit.maximumLvr !== undefined ? `max LVR ${(limit.maximumLvr * 100).toFixed(0)}%` : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  return [amountRange, lvrRange, limit.description].filter(Boolean).join(" · ");
}
