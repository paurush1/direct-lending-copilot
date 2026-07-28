"use client";

import { useMemo, useState } from "react";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { ui } from "@/lib/ui";
import { formatDate } from "@/lib/utils";

type IntegrationResponse = {
  sourceEventId: string;
  auditEventId: string | null;
  processingStatus: string;
  previousState: {
    readinessScore: number;
    frictionScore: number;
    operationalStatus: string;
    operatingQueue: string;
    documentStatus: string | null;
  };
  newState: {
    readinessScore: number;
    frictionScore: number;
    operationalStatus: string;
    operatingQueue: string;
    documentStatus: string | null;
  };
  rulesTriggered: Array<{
    ruleId: string;
    ruleName: string;
    result: string;
    contribution: string;
    rationale: string;
  }>;
  recommendedAction: string;
  processedAt: string;
};

type IntegrationStatusCounts = {
  applications?: number;
  documents?: number;
  customerInteractions?: number;
  sourceEvents?: number;
  auditEvents?: number;
};

function statusCount(
  status: Record<string, unknown> | null,
  key: keyof IntegrationStatusCounts,
) {
  const counts = status?.counts as IntegrationStatusCounts | undefined;
  return counts?.[key] ?? 0;
}

const systems = [
  {
    name: "Mock LOS",
    role: "Lifecycle and application-stage source signals",
    status: "Synthetic source",
  },
  {
    name: "Mock CRM",
    role: "Customer contact history and unresolved-question signals",
    status: "Synthetic source",
  },
  {
    name: "Mock document portal",
    role: "Document status changes used by this vertical slice",
    status: "Event enabled",
  },
  {
    name: "Rules engine",
    role: "Deterministic readiness, friction, queue and trace evaluation",
    status: "Server-side",
  },
] as const;

export function ConnectedSystemsPage() {
  const { hydrated, integrationStatus, refreshIntegratedApplication } = useApplicationStore();
  const [token, setToken] = useState("");
  const [result, setResult] = useState<IntegrationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"send" | "reset" | null>(null);

  const previewEvent = useMemo(
    () => ({
      eventType: "DOCUMENT_STATUS_CHANGED",
      sourceSystem: "MOCK_DOCUMENT_PORTAL",
      sourceRecordId: "DOC-EXT-1001-REVIEWED",
      applicationId: "APP-INTEGRATION-DEMO-001",
      eventTimestamp: new Date().toISOString(),
      payload: {
        documentType: "Payout statement",
        documentName: "Current lender payout statement",
        newStatus: "Reviewed",
      },
    }),
    [],
  );

  if (!hydrated) {
    return <LoadingPanel label="Loading connected systems..." />;
  }

  async function sendEvent() {
    setBusyAction("send");
    setError(null);
    setResult(null);

    const response = await fetch("/api/integrations/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-demo-token": token,
      },
      body: JSON.stringify({
        ...previewEvent,
        eventTimestamp: new Date().toISOString(),
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setError(payload.error ?? "Event processing failed.");
      setBusyAction(null);
      return;
    }

    setResult(payload as IntegrationResponse);
    await refreshIntegratedApplication();
    setBusyAction(null);
  }

  async function resetScenario() {
    setBusyAction("reset");
    setError(null);
    setResult(null);

    const response = await fetch("/api/demo/reset", {
      method: "POST",
      headers: {
        "x-demo-token": token,
      },
    });
    const payload = await response.json();

    if (!response.ok) {
      setError(payload.error ?? "Scenario reset failed.");
      setBusyAction(null);
      return;
    }

    await refreshIntegratedApplication();
    setBusyAction(null);
  }

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Connected systems"
        title="Functional integration demo"
        description="A synthetic document event is accepted by a Next API route, persisted, evaluated by deterministic rules, audited, and reflected across the workspace."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {systems.map((system) => (
            <article key={system.name} className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
              <StatusPill label={system.status} tone={system.status === "Event enabled" ? "teal" : "blue"} />
              <h2 className="mt-4 text-lg font-semibold text-slate-950">{system.name}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-700">{system.role}</p>
            </article>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Health"
        title="Runtime configuration"
        description="The status below is returned by the live API. The UI does not read or display server secrets."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <MetricTile label="Data mode" value={String(integrationStatus?.dataMode ?? "Checking")} />
          <MetricTile label="Database health" value={String(integrationStatus?.databaseHealth ?? "Checking")} />
          <MetricTile label="Applications" value={String(statusCount(integrationStatus, "applications"))} />
          <MetricTile label="Source events" value={String(statusCount(integrationStatus, "sourceEvents"))} />
          <MetricTile
            label="Last health check"
            value={
              typeof integrationStatus?.lastHealthCheckAt === "string"
                ? formatDate(integrationStatus.lastHealthCheckAt)
                : "Not checked"
            }
          />
        </div>
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
          {String(integrationStatus?.configurationState ?? "Waiting for integration status.")}
        </p>
      </SectionCard>

      <SectionCard
        eyebrow="Event simulator"
        title="Send payout-statement reviewed event"
        description="This demonstrates the requested vertical slice for APP-INTEGRATION-DEMO-001 / Alex Morgan."
      >
        <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-slate-950" htmlFor="demo-token">
              Demo API token
            </label>
            <input
              id="demo-token"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Enter the demo event token"
              className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-teal-700 focus:ring-4 focus:ring-teal-100"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={sendEvent}
                disabled={!token || busyAction !== null}
                className={ui.buttonPrimary}
              >
                {busyAction === "send" ? "Sending event..." : "Send event"}
              </button>
              <button
                type="button"
                onClick={resetScenario}
                disabled={!token || busyAction !== null}
                className={ui.buttonSecondary}
              >
                {busyAction === "reset" ? "Resetting..." : "Reset scenario"}
              </button>
            </div>
            {error ? (
              <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
                {error}
              </p>
            ) : null}
          </div>

          <div className="rounded-[1.5rem] border border-slate-200 bg-slate-950 p-5 text-sm text-slate-100">
            <p className="mb-3 font-semibold text-white">Preview payload</p>
            <pre className="max-h-[26rem] overflow-auto whitespace-pre-wrap break-words">
              {JSON.stringify(previewEvent, null, 2)}
            </pre>
          </div>
        </div>
      </SectionCard>

      {result ? (
        <SectionCard
          eyebrow="Processing result"
          title="Persisted before and after"
          description="These values come from the API response after persistence, rules, trace, and audit creation."
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricTile label="Processing status" value={result.processingStatus} />
            <MetricTile label="Source event ID" value={result.sourceEventId} />
            <MetricTile label="Audit event ID" value={result.auditEventId ?? "Not created"} />
            <MetricTile label="Processed at" value={formatDate(result.processedAt)} />
          </div>
          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            <StateCard title="Previous state" state={result.previousState} />
            <StateCard title="New state" state={result.newState} />
          </div>
          <div className="mt-6 rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-semibold text-slate-950">Recommended action</p>
            <p className="mt-2 text-sm leading-6 text-slate-700">{result.recommendedAction}</p>
          </div>
          <div className={`mt-6 ${ui.tableShell}`}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    {["Rule", "Result", "Contribution", "Rationale"].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {result.rulesTriggered.map((rule) => (
                    <tr key={rule.ruleId} className={ui.tableRow}>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-slate-950">{rule.ruleId}</p>
                        <p className="mt-1 text-slate-700">{rule.ruleName}</p>
                      </td>
                      <td className="px-4 py-4">
                        <StatusPill label={rule.result} tone={rule.result === "met" ? "green" : "white"} />
                      </td>
                      <td className="px-4 py-4 text-slate-700">{rule.contribution}</td>
                      <td className="px-4 py-4 text-slate-700">{rule.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 break-words text-base font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}

function StateCard({
  title,
  state,
}: {
  title: string;
  state: IntegrationResponse["previousState"];
}) {
  return (
    <article className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <dl className="mt-4 grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
        <div>
          <dt className="font-semibold text-slate-900">Readiness</dt>
          <dd>{state.readinessScore}%</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Friction</dt>
          <dd>{state.frictionScore}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Status</dt>
          <dd>{state.operationalStatus}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Queue</dt>
          <dd>{state.operatingQueue}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">Document</dt>
          <dd>{state.documentStatus ?? "Not captured"}</dd>
        </div>
      </dl>
    </article>
  );
}
