import Link from "next/link";
import { FormulaDetails } from "@/components/formula-details";
import type { MetricFormulaDetails } from "@/lib/types";
import { ui } from "@/lib/ui";

export function MetricCard({
  title,
  value,
  detail,
  formula,
  formulaDetails,
  href,
}: {
  title: string;
  value: string;
  detail: string;
  formula?: string;
  formulaDetails?: MetricFormulaDetails;
  href?: string;
}) {
  return (
    <article className={`${ui.metricCard} flex h-full flex-col rounded-[1.5rem] p-5`}>
      <p className="text-sm font-medium text-slate-600">{title}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      <div className="mt-2 flex-1">
        <p className="text-sm leading-6 text-slate-700">{detail}</p>
        {formula ? (
          <details className="mt-3 text-sm text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-800">
              Formula
            </summary>
            <FormulaDetails formula={formula} details={formulaDetails} />
          </details>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-teal-800 underline-offset-4 hover:text-teal-900 hover:underline"
        >
          View files
        </Link>
      ) : null}
    </article>
  );
}
