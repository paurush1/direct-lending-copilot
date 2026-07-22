"use client";

import Link from "next/link";
import { useState } from "react";

import { CopyButton } from "@/components/copy-button";
import { StatusPill } from "@/components/status-pill";
import { getAiProvider } from "@/lib/ai/aiProvider";
import { buildPortfolioCopilotContext } from "@/lib/ai/contextBuilder";
import { suggestedPortfolioPrompts } from "@/lib/ai/prompts";
import type { CopilotConfig } from "@/lib/ai/types";
import type { ApplicationWorkspace, PortfolioChatResponse } from "@/lib/types";
import { ui } from "@/lib/ui";

export function PortfolioCopilotPanel({
  applications,
  compact = false,
  showExpandLink = false,
  copilotConfig,
}: {
  applications: ApplicationWorkspace[];
  compact?: boolean;
  showExpandLink?: boolean;
  copilotConfig: CopilotConfig;
}) {
  const provider = getAiProvider(copilotConfig.provider);
  const defaultPrompt = suggestedPortfolioPrompts[0];
  const [prompt, setPrompt] = useState<string>(defaultPrompt);
  const [response, setResponse] = useState<PortfolioChatResponse>(() =>
    provider.chatWithPortfolio(applications, defaultPrompt),
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(nextPrompt?: string) {
    const finalPrompt = (nextPrompt ?? prompt).trim();

    if (!finalPrompt) {
      return;
    }

    setPrompt(finalPrompt);
    setError(null);

    if (copilotConfig.mode === "guided") {
      setResponse(provider.chatWithPortfolio(applications, finalPrompt));
      return;
    }

    setIsLoading(true);

    try {
      const apiResponse = await fetch("/api/copilot", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          scope: "portfolio",
          prompt: finalPrompt,
          context: buildPortfolioCopilotContext(applications),
        }),
      });

      if (!apiResponse.ok) {
        const payload = (await apiResponse.json()) as { error?: string };
        throw new Error(payload.error || "Unable to generate AI-assisted answer.");
      }

      const payload = (await apiResponse.json()) as PortfolioChatResponse;
      setResponse(payload);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to generate AI-assisted answer.",
      );
      setResponse(provider.chatWithPortfolio(applications, finalPrompt));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className={`grid gap-5 ${compact ? "xl:grid-cols-[0.84fr_1.16fr]" : "xl:grid-cols-[0.8fr_1.2fr]"}`}>
      <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label="Manager Copilot" tone="teal" />
          <StatusPill label={copilotConfig.badgeLabel} tone={copilotConfig.mode === "ai" ? "blue" : "white"} />
          <StatusPill label="Human review required" tone="amber" />
        </div>

        <div className="mt-4 rounded-[1.25rem] border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-700">
          {copilotConfig.mode === "guided"
            ? "Choose a guided question. Free-text AI is disabled in this demo mode."
            : "Use free-text or suggested prompts to generate an AI-assisted draft grounded in the current portfolio dataset."}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {suggestedPortfolioPrompts.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => void ask(item)}
              className={ui.queueInactive}
            >
              <span className="text-sm font-semibold leading-5">{item}</span>
            </button>
          ))}
        </div>

        {copilotConfig.mode === "ai" ? (
          <label className="mt-5 block">
            <span className="text-sm font-medium text-slate-800">Ask portfolio copilot</span>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={compact ? 3 : 4}
              className="mt-2 w-full rounded-[1.25rem] border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-teal-700"
            />
          </label>
        ) : (
          <div className="mt-5 rounded-[1.25rem] border border-dashed border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700">
            Selected guided question: <span className="font-semibold text-slate-950">{prompt}</span>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {copilotConfig.mode === "ai" ? (
            <button type="button" onClick={() => void ask()} className={ui.buttonPrimary} disabled={isLoading}>
              {isLoading ? "Generating..." : "Ask Copilot"}
            </button>
          ) : null}
          {showExpandLink ? (
            <Link href="/copilot" className={ui.buttonSecondary}>
              Open full Ask Copilot
            </Link>
          ) : null}
        </div>

        {error ? (
          <p className="mt-4 text-sm text-red-700">{error}</p>
        ) : null}
      </div>

      <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-teal-800">
              Ask Copilot
            </p>
            <h3 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">
              Portfolio response grounded in live applications and metrics
            </h3>
          </div>
          <CopyButton value={response.answer} label="Copy answer" />
        </div>

        <p className="mt-4 text-sm leading-7 text-slate-800">{response.answer}</p>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <ResponseList title="Evidence used" items={response.evidence} />
          <ResponseList title="Affected applications" items={response.affectedApplications ?? []} empty="No specific applications listed." />
          <ResponseList title="Recommended actions" items={response.recommendedActions ?? []} empty="No explicit recommended actions provided." />
          <ResponseStat label="Metric impacted" value={response.metricImpacted ?? "Operational prioritisation"} />
        </div>

        <div className="mt-5 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
          <p className="font-semibold">Human review note</p>
          <p className="mt-1">{response.humanReviewNote}</p>
        </div>

        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">
          {response.disclaimer}
        </p>
      </div>
    </div>
  );
}

function ResponseList({
  title,
  items,
  empty = "No items provided.",
}: {
  title: string;
  items: string[];
  empty?: string;
}) {
  const values = items.length ? items : [empty];

  return (
    <div>
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
        {values.map((item, index) => (
          <li key={`${title}-${index}-${item}`} className="rounded-2xl bg-slate-50 px-4 py-3">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResponseStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.25rem] border border-slate-200 bg-slate-50 px-4 py-4">
      <p className="text-sm font-semibold text-slate-950">{label}</p>
      <p className="mt-2 text-sm leading-6 text-slate-700">{value}</p>
    </div>
  );
}
