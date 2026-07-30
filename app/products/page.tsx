import { SectionCard } from "@/components/section-card";
import { getFoundationProductRequirementsView } from "@/lib/server/foundation/repository";
import { ui } from "@/lib/ui";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const view = await getFoundationProductRequirementsView();
  const selectedProduct = view.products[0];

  if (!selectedProduct) {
    return (
      <SectionCard
        eyebrow="Product requirements"
        title="No product requirements are available yet"
        description="Run the Supabase seed or product ingestion pipeline to populate governed public product requirements."
      >
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
          Public product fit remains separate from credit policy and does not produce approval or decline.
        </p>
      </SectionCard>
    );
  }

  const selectedVariant = selectedProduct.variants[0];
  const currentSource = selectedProduct.sourceVersions.find((source) => source.isCurrent) ?? selectedProduct.sourceVersions[0];
  const currentRates = selectedVariant?.rates.filter((rate) => rate.isCurrent) ?? [];

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Product requirements"
        title={`${selectedProduct.brandName} · ${selectedProduct.productName}`}
        description="A contextual, Supabase-backed view of public product facts used for operational product-fit guidance. This is not internal credit policy and does not approve or decline an application."
      >
        <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[1.5rem] border border-slate-300 bg-slate-50 p-5">
            <div className="flex flex-wrap gap-2">
              <span className={ui.badgeSuccess}>{selectedProduct.brandSourceStatus}</span>
              <span className={ui.badgeNeutral}>{selectedProduct.sourceSystem}</span>
            </div>
            <h3 className="mt-4 text-2xl font-semibold text-slate-950">{selectedVariant?.name ?? selectedProduct.productName}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{selectedProduct.description}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <MiniMetric label="Source reviewed" value={currentSource ? formatDate(currentSource.reviewedAt) : "Not supplied"} />
              <MiniMetric label="Effective date" value={currentSource ? formatDate(currentSource.effectiveFrom) : "Not supplied"} />
              <MiniMetric label="Linked applications" value={`${selectedVariant?.linkedApplicationCount ?? 0}`} />
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-slate-300 bg-white p-5">
            <p className="text-sm font-semibold text-slate-950">Current public rates</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {currentRates.length ? (
                currentRates.map((rate) => (
                  <div key={`${rate.rateType}-${rate.effectiveFrom}`} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">{rate.rateType}</p>
                    <p className="mt-2 text-3xl font-semibold text-slate-950">{formatRate(rate.rateValue)}</p>
                    <p className="mt-1 text-xs text-slate-700">
                      Comparison {rate.comparisonRate === null ? "not supplied" : formatRate(rate.comparisonRate)}
                    </p>
                  </div>
                ))
              ) : (
                <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">No current rate supplied by the selected source.</p>
              )}
            </div>
          </div>
        </div>
      </SectionCard>

      {selectedVariant ? (
        <SectionCard
          eyebrow="Rule-ready facts"
          title="Public eligibility, limits and evidence requirements"
          description="These normalized requirements can be evaluated by public product-fit rules without being represented as the lender’s internal credit policy."
        >
          <div className="grid gap-4 xl:grid-cols-3">
            <FactGroup
              title="Public eligibility and limits"
              items={[
                ...selectedVariant.requirements.map((requirement) =>
                  `${labelize(requirement.category)}: ${requirement.operator} ${formatStructuredValue(requirement.value)}${requirement.unit ? ` ${requirement.unit}` : ""}`,
                ),
                ...selectedVariant.limits.map((limit) =>
                  `${labelize(limit.limitType)}: ${limit.operator} ${limit.value ?? "not supplied"}${limit.unit ? ` ${limit.unit}` : ""}`,
                ),
              ]}
            />
            <FactGroup
              title="Fees and product features"
              items={[
                ...selectedVariant.fees.map((fee) =>
                  `${fee.feeName}: ${fee.amount === null ? "not supplied" : fee.amount === 0 ? "$0" : `$${fee.amount.toLocaleString()}`}`,
                ),
                ...selectedVariant.features.map((feature) =>
                  `${labelize(feature.featureType)}: ${formatStructuredValue(feature.featureValue)}`,
                ),
              ]}
            />
            <FactGroup
              title="Evidence and control boundary"
              items={[
                ...selectedVariant.requirements.map((requirement) => `${labelize(requirement.category)} source: ${requirement.sourceUrl}`),
                selectedVariant.requirements[0]?.disclaimer ?? "Published guidance only; not internal credit policy.",
              ]}
            />
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        eyebrow="Source history"
        title="Source and version history"
        description="Raw source history, rates and variants are intentionally collapsed here so the default view stays operational."
      >
        <details className="rounded-[1.5rem] border border-slate-300 bg-slate-50 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-slate-950">
            Show source/version history and all variants
          </summary>
          <div className="mt-5 space-y-5">
            <div className={ui.tableShell}>
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Effective</th>
                    <th className="px-4 py-3">Reviewed</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedProduct.sourceVersions.map((sourceVersion) => (
                    <tr key={sourceVersion.id} className={ui.tableRow}>
                      <td className="px-4 py-3 font-semibold text-slate-950">{sourceVersion.sourceLabel}</td>
                      <td className="px-4 py-3">{sourceVersion.sourceVersion}</td>
                      <td className="px-4 py-3">{formatDate(sourceVersion.effectiveFrom)}</td>
                      <td className="px-4 py-3">{formatDate(sourceVersion.reviewedAt)}</td>
                      <td className="px-4 py-3">{sourceVersion.isCurrent ? "Current" : "Historic"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              {selectedProduct.variants.map((variant) => (
                <article key={variant.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-950">{variant.name}</p>
                  <p className="mt-1 text-sm text-slate-700">
                    {variant.loanPurpose || "Purpose not supplied"} · {variant.repaymentType || "Repayment type not supplied"}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </details>
      </SectionCard>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">{label}</p>
      <p className="mt-2 text-sm font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function FactGroup({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <div className="mt-3 space-y-2">
        {(items.length ? items : ["Not supplied by current source."]).map((item, index) => (
          <p key={`${title}-${index}-${item}`} className="text-sm leading-6 text-slate-700">{item}</p>
        ))}
      </div>
    </div>
  );
}

function formatRate(value: number) {
  return `${(value * 100).toFixed(2)}%`;
}

function labelize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatStructuredValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "not supplied";
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}
