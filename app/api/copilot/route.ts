import { NextResponse } from "next/server";

import { getCopilotConfig } from "@/lib/ai/config";
import { askOpenAiApplication, askOpenAiPortfolio } from "@/lib/ai/openaiProvider";
import type { ApplicationCopilotContext, PortfolioCopilotContext } from "@/lib/ai/types";

type CopilotRequestBody =
  | {
      scope: "portfolio";
      prompt: string;
      context: PortfolioCopilotContext;
    }
  | {
      scope: "application";
      prompt: string;
      context: ApplicationCopilotContext;
    };

export async function POST(request: Request) {
  const config = getCopilotConfig();

  if (config.mode !== "ai") {
    return NextResponse.json(
      {
        error: "Real AI mode is not enabled. Guided insights mode is active.",
      },
      { status: 400 },
    );
  }

  const body = (await request.json()) as CopilotRequestBody;

  if (!body?.prompt?.trim()) {
    return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
  }

  try {
    if (body.scope === "portfolio") {
      const response = await askOpenAiPortfolio(body.context, body.prompt);
      return NextResponse.json(response);
    }

    const response = await askOpenAiApplication(body.context, body.prompt);
    return NextResponse.json(response);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown AI provider error.";

    return NextResponse.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
