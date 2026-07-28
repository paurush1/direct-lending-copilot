import Link from "next/link";

import { getStageStats } from "@/lib/analytics";
import type { ApplicationWorkspace } from "@/lib/types";

export function LifecycleFunnel({
  applications,
  selectedStage,
}: {
  applications: ApplicationWorkspace[];
  selectedStage?: string;
}) {
  const stats = getStageStats(applications);

  return (
    <div className="grid gap-3 lg:grid-cols-7">
      {stats.map((stageStat, index) => {
        const selected = selectedStage === stageStat.stage;

        return (
          <Link
            key={stageStat.stage}
            href={`/applications?stage=${encodeURIComponent(stageStat.stage)}`}
            className={[
              "group relative rounded-[1.35rem] border px-4 py-4 text-left shadow-sm transition focus:outline-none focus:ring-2 focus:ring-teal-700 focus:ring-offset-2 lg:min-h-[11.5rem]",
              selected
                ? "border-slate-950 bg-slate-950 text-white"
                : "border-slate-200 bg-white text-slate-950 hover:border-teal-700 hover:bg-teal-50",
            ].join(" ")}
            aria-current={selected ? "page" : undefined}
          >
            <div
              className={[
                "hidden lg:block absolute right-[-0.72rem] top-1/2 h-6 w-6 -translate-y-1/2 rotate-45 border-r border-t",
                index === stats.length - 1 ? "lg:hidden" : "",
                selected
                  ? "border-slate-950 bg-slate-950"
                  : "border-slate-200 bg-white group-hover:border-teal-700 group-hover:bg-teal-50",
              ].join(" ")}
              aria-hidden="true"
            />
            <p className={selected ? "text-xs font-semibold uppercase tracking-[0.18em] text-teal-100" : "text-xs font-semibold uppercase tracking-[0.18em] text-teal-800"}>
              Stage {index + 1}
            </p>
            <h3 className="mt-3 text-sm font-semibold leading-5">{stageStat.stage}</h3>
            <dl className={selected ? "mt-4 grid gap-2 text-xs text-slate-100" : "mt-4 grid gap-2 text-xs text-slate-700"}>
              <div>
                <dt className="font-semibold">Applications</dt>
                <dd>{stageStat.applications} ({stageStat.percentageOfCohort}% of cohort)</dd>
              </div>
              <div>
                <dt className="font-semibold">Prev. conversion</dt>
                <dd>{stageStat.conversionFromPrevious === null ? "Start" : `${stageStat.conversionFromPrevious}%`}</dd>
              </div>
              <div>
                <dt className="font-semibold">Median days</dt>
                <dd>{stageStat.medianDays.toFixed(1)}</dd>
              </div>
              <div>
                <dt className="font-semibold">SLA breaches</dt>
                <dd>{stageStat.breached}</dd>
              </div>
            </dl>
          </Link>
        );
      })}
    </div>
  );
}
