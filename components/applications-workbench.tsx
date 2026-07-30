"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import {
  filterApplicationsForQueue,
  getOperatingQueueSummaries,
} from "@/lib/operating-queues";
import type { DisplayedApplication } from "@/lib/rules/simulation-display";
import { lifecycleStages, today } from "@/lib/types";
import { ui } from "@/lib/ui";
import { formatDate, unique } from "@/lib/utils";

type SortKey =
  | "customer"
  | "stage"
  | "readiness"
  | "friction"
  | "sla"
  | "missing"
  | "lastActivity";

interface WorkbenchQuery {
  view?: string;
  search?: string;
  stage?: string;
  purpose?: string;
  owner?: string;
  source?: string;
  updated?: string;
  blocker?: string;
  driver?: string;
  segment?: string;
  theme?: string;
}

export function ApplicationsWorkbench({
  initialQuery = {},
}: {
  initialQuery?: WorkbenchQuery;
}) {
  const {
    displayedApplications,
    hydrated,
    activeRuleSimulation,
  } = useApplicationStore();
  const initialView = initialQuery.view ?? "All active applications";
  const [selectedView] = useState(initialView);
  const [search, setSearch] = useState(initialQuery.search ?? "");
  const [stage, setStage] = useState(initialQuery.stage ?? "All stages");
  const [purpose] = useState(initialQuery.purpose ?? "All purposes");
  const [owner, setOwner] = useState(initialQuery.owner ?? "All teams");
  const [source, setSource] = useState(initialQuery.source ?? "All sources");
  const [updatedFilter, setUpdatedFilter] = useState(initialQuery.updated ?? "latest");
  const [viewAll, setViewAll] = useState(initialQuery.updated === "all");
  const [sortKey, setSortKey] = useState<SortKey>("friction");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [simulationAffectedOnly, setSimulationAffectedOnly] = useState(false);
  const blockerQuery = initialQuery.blocker;
  const driverQuery = initialQuery.driver;
  const segmentQuery = initialQuery.segment;
  const themeQuery = initialQuery.theme;

  const filteredApplications = useMemo(() => {
    let next = filterApplicationsForQueue(displayedApplications, selectedView);
    const latestDate = displayedApplications
      .map((application) => application.lastCustomerActivityDate)
      .sort()
      .at(-1);

    if (activeRuleSimulation && simulationAffectedOnly) {
      next = next.filter((application) => application.simulation?.isAffected);
    }

    if (!viewAll) {
      if (updatedFilter === "latest" && latestDate) {
        next = next.filter((application) => application.lastCustomerActivityDate === latestDate);
      }

      if (updatedFilter === "24h") {
        next = next.filter((application) => application.lastCustomerActivityDate >= today);
      }
    }

    if (stage !== "All stages") {
      next = next.filter((application) => application.lifecycleStage === stage);
    }

    if (purpose !== "All purposes") {
      next = next.filter((application) => application.loanRequest.loanPurpose === purpose);
    }

    if (owner !== "All teams") {
      next = next.filter((application) => application.ownerTeam === owner);
    }

    if (source !== "All sources") {
      next = next.filter((application) => (application.sourceTag ?? "Synthetic demo data") === source);
    }

    if (blockerQuery) {
      next = next.filter((application) =>
        blockerQuery === "income"
          ? application.missingDocuments.some((document) =>
              ["Latest payslips", "Bonus income evidence", "Business activity statements"].includes(document),
            )
          : application.missingDocuments.includes(blockerQuery),
      );
    }

    if (driverQuery) {
      next = next.filter((application) =>
        application.friction.topDrivers.includes(driverQuery),
      );
    }

    if (segmentQuery) {
      next = next.filter(
        (application) => application.customerProfile.customerSegment === segmentQuery,
      );
    }

    if (themeQuery) {
      next = next.filter((application) => application.cxThemes.includes(themeQuery));
    }

    if (search.trim()) {
      const term = search.toLowerCase();
      next = next.filter((application) =>
        [
          application.customerProfile.customerName,
          application.primaryBlocker,
          application.supportTheme,
          application.customerConcern,
        ]
          .join(" ")
          .toLowerCase()
          .includes(term),
      );
    }

    next.sort((left, right) => compareApplications(left, right, sortKey, sortDirection));
    return next;
  }, [
    displayedApplications,
    activeRuleSimulation,
    blockerQuery,
    driverQuery,
    owner,
    purpose,
    search,
    segmentQuery,
    selectedView,
    simulationAffectedOnly,
    sortDirection,
    sortKey,
    source,
    stage,
    themeQuery,
    updatedFilter,
    viewAll,
  ]);

  if (!hydrated) {
    return <LoadingPanel label="Loading applications workbench..." />;
  }

  const queueSummaries = getOperatingQueueSummaries(displayedApplications);
  const stageOptions = ["All stages", ...lifecycleStages];
  const ownerOptions = ["All teams", ...unique(displayedApplications.map((item) => item.ownerTeam))];
  const sourceOptions = ["All sources", ...unique(displayedApplications.map((item) => item.sourceTag ?? "Synthetic demo data"))];

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Applications Workbench"
        title="Latest source updates"
        description="By default this view focuses on applications updated in the latest ingestion-style refresh. Use View all applications for the full portfolio."
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <CompactStat label="Visible applications" value={String(filteredApplications.length)} />
          <CompactStat label="Total workspace" value={String(displayedApplications.length)} />
          <CompactStat label="Operating queues" value={String(queueSummaries.length)} />
          <CompactStat label="Source filter" value={source} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setViewAll(false);
              setUpdatedFilter("latest");
            }}
            className={!viewAll && updatedFilter === "latest" ? ui.tabActive : ui.tabInactive}
          >
            Latest ingestion updates
          </button>
          <button
            type="button"
            onClick={() => {
              setViewAll(false);
              setUpdatedFilter("24h");
            }}
            className={!viewAll && updatedFilter === "24h" ? ui.tabActive : ui.tabInactive}
          >
            Updated last 24 hours
          </button>
          <button
            type="button"
            onClick={() => {
              setViewAll(true);
              setUpdatedFilter("all");
            }}
            className={viewAll ? ui.tabActive : ui.tabInactive}
          >
            View all applications
          </button>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Workbench"
        title="Applications"
        description="Sort by readiness, friction, SLA, or customer activity to focus the team where intervention matters most."
      >
        {activeRuleSimulation ? (
          <div className="mb-4 rounded-[1.5rem] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-bold">Simulation overlay active</p>
            <p className="mt-1">
              Workbench scores, queues, saved-view counts and filters are showing draft rule-set outcomes while baseline values remain visible on affected rows.
            </p>
          </div>
        ) : null}
        <div className="grid gap-3 xl:grid-cols-5">
          <InputField label="Search">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Customer, blocker, theme"
              className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700"
            />
          </InputField>
          <SelectField label="Lifecycle stage" value={stage} onChange={setStage} options={stageOptions} />
          <SelectField label="Source" value={source} onChange={setSource} options={sourceOptions} />
          <SelectField label="Owner/team" value={owner} onChange={setOwner} options={ownerOptions} />
          <InputField label="Sort">
            <div className="flex gap-2">
              <select
                value={sortKey}
                onChange={(event) => setSortKey(event.target.value as SortKey)}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700"
              >
                <option value="friction">Friction</option>
                <option value="readiness">Readiness</option>
                <option value="stage">Stage</option>
                <option value="customer">Customer</option>
                <option value="sla">SLA</option>
                <option value="missing">Missing docs</option>
                <option value="lastActivity">Last activity</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setSortDirection((current) => (current === "asc" ? "desc" : "asc"))
                }
                className={ui.buttonSecondary}
              >
                {sortDirection === "asc" ? "Asc" : "Desc"}
              </button>
            </div>
          </InputField>
        </div>
        {activeRuleSimulation ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSimulationAffectedOnly((current) => !current)}
              className={simulationAffectedOnly ? ui.navActive : ui.navInactive}
            >
              Simulation-affected applications
            </button>
          </div>
        ) : null}

        {filteredApplications.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="No applications match this view"
              description="Try broadening filters, viewing all applications, or generating a new Synthetic LOS portfolio through Data Hub."
              ctaHref="/data"
              ctaLabel="Open Data Hub"
            />
          </div>
        ) : (
          <>
            <div className={`mt-5 hidden lg:block ${ui.tableShell}`}>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className={ui.tableHead}>
                    <tr>
                      {[
                        "Customer",
                        "Stage",
                        "Readiness",
                        "Friction",
                        "Primary issue",
                        "Next action",
                        "Updated",
                        "Open",
                      ].map((column) => (
                        <th key={column} className="px-4 py-3 font-semibold">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredApplications.map((application) => (
                      <WorkbenchRow key={application.id} application={application} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="mt-5 grid gap-4 lg:hidden">
              {filteredApplications.map((application) => (
                <MobileApplicationCard key={application.id} application={application} />
              ))}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}

function CompactStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.35rem] border border-slate-300 bg-slate-50 p-4">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 text-xl font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function compareApplications(
  left: DisplayedApplication,
  right: DisplayedApplication,
  key: SortKey,
  direction: "asc" | "desc",
) {
  const modifier = direction === "asc" ? 1 : -1;
  const leftValue =
    key === "customer"
      ? left.customerProfile.customerName
      : key === "stage"
        ? left.lifecycleStage
        : key === "readiness"
          ? left.readiness.percentage
          : key === "friction"
            ? left.friction.score
            : key === "sla"
              ? left.slaStatus
              : key === "missing"
                ? left.missingDocuments.length
                : left.lastCustomerActivityDate;
  const rightValue =
    key === "customer"
      ? right.customerProfile.customerName
      : key === "stage"
        ? right.lifecycleStage
        : key === "readiness"
          ? right.readiness.percentage
          : key === "friction"
            ? right.friction.score
            : key === "sla"
              ? right.slaStatus
              : key === "missing"
                ? right.missingDocuments.length
                : right.lastCustomerActivityDate;

  if (leftValue < rightValue) {
    return -1 * modifier;
  }

  if (leftValue > rightValue) {
    return 1 * modifier;
  }

  return 0;
}

function toneForFriction(label: string) {
  if (label === "At risk of abandonment") {
    return "red" as const;
  }
  if (label === "High friction") {
    return "amber" as const;
  }
  if (label === "Moderate friction") {
    return "amber" as const;
  }
  return "green" as const;
}

function toneForReadiness(label: string) {
  if (label === "Settlement prep ready") {
    return "green" as const;
  }
  if (label === "Lending review ready") {
    return "teal" as const;
  }
  if (label === "Customer action required") {
    return "amber" as const;
  }
  return "red" as const;
}

function WorkbenchRow({ application }: { application: DisplayedApplication }) {
  const nextBestAction = application.nextBestActions[0]?.title ?? "Manual review required";
  const simulation = application.simulation?.isAffected ? application.simulation.result : null;

  return (
    <tr className={`${ui.tableRow} align-top text-slate-900`}>
      <td className="px-4 py-3.5">
        <p className="font-semibold">{application.customerProfile.customerName}</p>
        <p className="mt-1 font-mono text-xs text-slate-500">{application.id}</p>
        <p className="mt-1 text-xs text-slate-600">{application.sourceTag ?? "Synthetic demo data"}</p>
      </td>
      <td className="px-4 py-3.5">
        <StatusPill label={application.lifecycleStage} tone="white" />
        <p className="mt-2 text-xs text-slate-600">{application.stage}</p>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex flex-col gap-2">
          <p className="font-semibold tabular-nums">{application.readiness.percentage}%</p>
          {simulation ? (
            <p className="text-xs font-semibold text-teal-800">
              {simulation.currentReadiness}% to {simulation.simulatedReadiness}% · {formatDelta(simulation.readinessDelta)}
            </p>
          ) : null}
          <StatusPill label={application.readiness.label} tone={toneForReadiness(application.readiness.label)} />
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex flex-col gap-2">
          <p className="font-semibold tabular-nums">{application.friction.score}</p>
          {simulation ? (
            <p className="text-xs font-semibold text-teal-800">
              {simulation.currentFriction} to {simulation.simulatedFriction} · {formatDelta(simulation.frictionDelta)}
            </p>
          ) : null}
          <StatusPill label={application.friction.label} tone={toneForFriction(application.friction.label)} />
        </div>
      </td>
      <td className="px-4 py-3.5 text-slate-700">
        <p className="max-w-[18rem] truncate" title={application.primaryBlocker}>
          {application.primaryBlocker}
        </p>
      </td>
      <td className="px-4 py-3.5 text-slate-700">
        <p className="max-w-[16rem] truncate" title={nextBestAction}>{nextBestAction}</p>
      </td>
      <td className="px-4 py-3.5">
        <p>{formatDate(application.lastCustomerActivityDate)}</p>
        <p className="mt-1 text-xs text-slate-600">{application.daysInCurrentStage} day(s) in stage</p>
      </td>
      <td className="px-4 py-3.5">
        <Link href={`/applications/${application.id}`} className={ui.buttonPrimary}>
          Open
        </Link>
      </td>
    </tr>
  );
}

function MobileApplicationCard({ application }: { application: DisplayedApplication }) {
  const simulation = application.simulation?.isAffected ? application.simulation.result : null;

  return (
    <article className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap gap-2">
        <StatusPill label={application.lifecycleStage} tone="white" />
        <StatusPill label={application.operationalStatus} tone={application.operationalStatus === "Dormant" || application.operationalStatus === "SLA breached" ? "red" : "teal"} />
        <StatusPill label={application.friction.label} tone={toneForFriction(application.friction.label)} />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-slate-950">
        {application.customerProfile.customerName}
      </h3>
      <p className="mt-1 font-mono text-xs text-slate-500">{application.id}</p>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        {application.primaryBlocker}
      </p>
      <dl className="mt-4 grid gap-3 text-sm text-slate-700">
        <div>
          <dt className="font-semibold text-slate-900">Readiness</dt>
          <dd>
            {application.readiness.percentage}%
            {simulation ? (
              <span className="ml-2 font-semibold text-teal-800">
                {simulation.currentReadiness}% → {simulation.simulatedReadiness}%
              </span>
            ) : null}
          </dd>
        </div>
        {simulation ? (
          <div>
            <dt className="font-semibold text-slate-900">Queue</dt>
            <dd>{simulation.currentQueue} → {simulation.simulatedQueue}</dd>
          </div>
        ) : null}
        <div>
          <dt className="font-semibold text-slate-900">Missing docs</dt>
          <dd>{application.missingDocuments.join(", ") || "None"}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Last activity</dt>
          <dd>{formatDate(application.lastCustomerActivityDate)}</dd>
        </div>
      </dl>
      <Link
        href={`/applications/${application.id}`}
        className={`mt-5 ${ui.buttonPrimary}`}
      >
        Open application
      </Link>
    </article>
  );
}

function formatDelta(delta: number) {
  return `${delta > 0 ? "+" : ""}${delta}`;
}

function InputField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-2">
      <span className="text-sm font-medium text-slate-800">{label}</span>
      {children}
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <InputField label={label}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </InputField>
  );
}
