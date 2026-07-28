"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { LifecycleFunnel } from "@/components/lifecycle-funnel";
import { LoadingPanel } from "@/components/loading-panel";
import { MetricCard } from "@/components/metric-card";
import { OperatingQueueSelector } from "@/components/operating-queue-selector";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { getOverviewMetrics } from "@/lib/analytics";
import {
  filterApplicationsForQueue,
  getOperatingQueueSummaries,
} from "@/lib/operating-queues";
import { lifecycleStages, type ApplicationWorkspace } from "@/lib/types";
import { ui } from "@/lib/ui";
import { formatCurrency, formatDate, formatPercent, unique } from "@/lib/utils";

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
  const { applications, hydrated } = useApplicationStore();
  const initialView = initialQuery.view ?? "All active applications";
  const [selectedView, setSelectedView] = useState(initialView);
  const [search, setSearch] = useState(initialQuery.search ?? "");
  const [stage, setStage] = useState(initialQuery.stage ?? "All stages");
  const [purpose, setPurpose] = useState(initialQuery.purpose ?? "All purposes");
  const [owner, setOwner] = useState(initialQuery.owner ?? "All teams");
  const [sortKey, setSortKey] = useState<SortKey>("friction");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const blockerQuery = initialQuery.blocker;
  const driverQuery = initialQuery.driver;
  const segmentQuery = initialQuery.segment;
  const themeQuery = initialQuery.theme;

  const filteredApplications = useMemo(() => {
    let next = filterApplicationsForQueue(applications, selectedView);

    if (stage !== "All stages") {
      next = next.filter((application) => application.lifecycleStage === stage);
    }

    if (purpose !== "All purposes") {
      next = next.filter((application) => application.loanRequest.loanPurpose === purpose);
    }

    if (owner !== "All teams") {
      next = next.filter((application) => application.ownerTeam === owner);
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
    applications,
    blockerQuery,
    driverQuery,
    owner,
    purpose,
    search,
    segmentQuery,
    selectedView,
    sortDirection,
    sortKey,
    stage,
    themeQuery,
  ]);

  if (!hydrated) {
    return <LoadingPanel label="Loading applications workbench..." />;
  }

  const metrics = getOverviewMetrics(applications);
  const queueSummaries = getOperatingQueueSummaries(applications);
  const stageOptions = ["All stages", ...lifecycleStages];
  const purposeOptions = ["All purposes", ...unique(applications.map((item) => item.loanRequest.loanPurpose))];
  const ownerOptions = ["All teams", ...unique(applications.map((item) => item.ownerTeam))];

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Applications Workbench"
        title="Operating view for direct digital home-lending files"
        description="Search, filter, sort, and triage applications so customer and lending operations teams can act on the right files quickly."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {metrics.map((metric) => (
            <MetricCard
              key={metric.key}
              title={metric.title}
              value={metric.value}
              detail={metric.description}
              formula={metric.formula}
              formulaDetails={metric.formulaDetails}
              href={metric.href}
            />
          ))}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Lifecycle funnel"
        title="Application journey health"
        description="Click a lifecycle stage to focus the workbench without mixing stage, status and blocker."
      >
        <LifecycleFunnel applications={applications} selectedStage={stage} />
      </SectionCard>

      <SectionCard
        eyebrow="Saved views"
        title="Main operating queues"
        description="Switch quickly between the most common customer-operations slices."
      >
        <OperatingQueueSelector
          queues={queueSummaries}
          selectedKey={selectedView}
          onSelect={setSelectedView}
        />
      </SectionCard>

      <SectionCard
        eyebrow="Workbench"
        title="Applications"
        description="Sort by readiness, friction, SLA, or customer activity to focus the team where intervention matters most."
      >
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
          <SelectField label="Loan purpose" value={purpose} onChange={setPurpose} options={purposeOptions} />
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

        {filteredApplications.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="No applications match this view"
              description="Try broadening the filters, selecting another saved view, or importing more synthetic files through Upload Centre."
              ctaHref="/upload"
              ctaLabel="Open Upload Centre"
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
                        "Lifecycle",
                        "Status",
                        "Readiness",
                        "Friction risk",
                        "SLA",
                        "Next-best action",
                        "Owner",
                        "Missing docs",
                        "Last activity",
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

function compareApplications(
  left: ApplicationWorkspace,
  right: ApplicationWorkspace,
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

function toneForSla(label: string) {
  if (label === "Breached") {
    return "red" as const;
  }
  if (label === "Watch") {
    return "amber" as const;
  }
  return "green" as const;
}

function WorkbenchRow({ application }: { application: ApplicationWorkspace }) {
  const missingDocumentsSummary = summarizeMissingDocuments(application.missingDocuments);
  const nextBestAction = application.nextBestActions[0]?.title ?? "Manual review required";

  return (
    <tr className={`${ui.tableRow} align-top text-slate-900`}>
      <td className="px-4 py-3.5">
        <div className="min-h-[4.5rem]">
          <p className="font-semibold">{application.customerProfile.customerName}</p>
          <p className="mt-1 text-slate-600">{application.loanRequest.loanPurpose}</p>
          <p className="mt-1 text-slate-600">
          {formatCurrency(application.loanRequest.requestedAmount)} at{" "}
          {formatPercent(application.loanRequest.estimatedLvr)}
          </p>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] items-center">
          <div>
            <StatusPill label={application.lifecycleStage} tone="white" />
            <p className="mt-2 text-xs text-slate-600">Source: {application.stage}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] items-center">
          <StatusPill
            label={application.operationalStatus}
            tone={
              application.operationalStatus === "SLA breached" ||
              application.operationalStatus === "Dormant"
                ? "red"
                : application.operationalStatus.includes("required")
                  ? "amber"
                  : application.operationalStatus === "Ready for review"
                    ? "teal"
                    : "green"
            }
          />
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] flex-col justify-center gap-2">
          <p className="font-semibold tabular-nums">{application.readiness.percentage}%</p>
          <StatusPill label={application.readiness.label} tone={toneForReadiness(application.readiness.label)} />
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] flex-col justify-center gap-2">
          <p className="font-semibold tabular-nums">{application.friction.score}</p>
          <StatusPill label={application.friction.label} tone={toneForFriction(application.friction.label)} />
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] items-center">
          <StatusPill label={application.slaStatus} tone={toneForSla(application.slaStatus)} />
        </div>
      </td>
      <td className="px-4 py-3.5 text-slate-700">
        <div className="flex min-h-[4.5rem] items-center">
          <p className="max-w-[16rem] truncate" title={nextBestAction}>
            {nextBestAction}
          </p>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="min-h-[4.5rem]">
          <p>{application.ownerTeam}</p>
          <p className="mt-1 text-slate-600">{application.contactCount} contact(s)</p>
        </div>
      </td>
      <td className="px-4 py-3.5 text-slate-700">
        <div className="flex min-h-[4.5rem] items-center">
          <p className="max-w-[16rem]" title={application.missingDocuments.join(", ") || "None"}>
            {missingDocumentsSummary}
          </p>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="min-h-[4.5rem]">
          <p>{formatDate(application.lastCustomerActivityDate)}</p>
          <p className="mt-1 text-slate-600">{application.daysInCurrentStage} day(s) in stage</p>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex min-h-[4.5rem] items-center justify-start">
          <Link
            href={`/applications/${application.id}`}
            className={ui.buttonPrimary}
          >
            Open
          </Link>
        </div>
      </td>
    </tr>
  );
}

function summarizeMissingDocuments(documents: string[]) {
  if (!documents.length) {
    return "None";
  }

  if (documents.length <= 2) {
    return documents.join(", ");
  }

  return `${documents.slice(0, 2).join(", ")} +${documents.length - 2} more`;
}

function MobileApplicationCard({ application }: { application: ApplicationWorkspace }) {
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
      <p className="mt-2 text-sm leading-6 text-slate-700">
        {application.primaryBlocker}
      </p>
      <dl className="mt-4 grid gap-3 text-sm text-slate-700">
        <div>
          <dt className="font-semibold text-slate-900">Readiness</dt>
          <dd>{application.readiness.percentage}%</dd>
        </div>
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
