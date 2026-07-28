import katex from "katex";

import type { MetricFormulaDetails } from "@/lib/types";

export function FormulaDetails({
  formula,
  details,
}: {
  formula: string;
  details?: MetricFormulaDetails;
}) {
  if (!details) {
    return <p className="mt-2 leading-6">{formula}</p>;
  }

  const renderedFormula = katex.renderToString(details.latex, {
    displayMode: true,
    throwOnError: false,
    strict: false,
  });

  return (
    <div className="mt-3 space-y-3">
      <div
        className="overflow-x-auto rounded-2xl border border-slate-200 bg-white px-3 py-2 text-slate-950"
        aria-label={details.accessibleText}
        dangerouslySetInnerHTML={{ __html: renderedFormula }}
      />
      <p className="rounded-2xl bg-slate-100 px-3 py-2 font-mono text-xs text-slate-800">
        {details.expression}
      </p>
      <dl className="grid gap-2 text-xs leading-5 text-slate-700">
        <div>
          <dt className="font-semibold text-slate-900">Cohort</dt>
          <dd>{details.cohort}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Date range</dt>
          <dd>{details.dateRange}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Exclusions</dt>
          <dd>{details.exclusions}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Last calculated</dt>
          <dd>{details.lastCalculatedAt}</dd>
        </div>
      </dl>
    </div>
  );
}
