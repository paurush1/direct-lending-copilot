import "server-only";

import type { ApplicationCopilotContext, CopilotMode, PortfolioCopilotContext } from "@/lib/ai/types";
import type { FileChatResponse, PortfolioChatResponse } from "@/lib/types";

import { getCopilotConfig } from "@/lib/ai/config";
import {
  applicationCopilotDeveloperPrompt,
  fileCopilotResponseSchema,
  portfolioCopilotDeveloperPrompt,
  portfolioCopilotResponseSchema,
} from "@/lib/ai/prompts";

type CopilotScope = "portfolio" | "application";

function extractJsonPayload(response: unknown) {
  if (!response || typeof response !== "object") {
    throw new Error("OpenAI response payload was empty.");
  }

  const candidate = (response as { output?: Array<{ content?: Array<{ type?: string; text?: string }> }> }).output
    ?.flatMap((item) => item.content ?? [])
    .find((content) => content.type === "output_text" && typeof content.text === "string");

  if (!candidate?.text) {
    throw new Error("OpenAI response did not include output text.");
  }

  return JSON.parse(candidate.text);
}

async function callOpenAiJson<T>({
  prompt,
  scope,
  context,
}: {
  prompt: string;
  scope: CopilotScope;
  context: ApplicationCopilotContext | PortfolioCopilotContext;
}): Promise<T> {
  const config = getCopilotConfig();

  if (config.mode !== "ai" || !process.env.OPENAI_API_KEY) {
    throw new Error("OpenAI mode is not configured.");
  }

  const schema =
    scope === "portfolio" ? portfolioCopilotResponseSchema : fileCopilotResponseSchema;
  const developerPrompt =
    scope === "portfolio"
      ? portfolioCopilotDeveloperPrompt
      : applicationCopilotDeveloperPrompt;

  const apiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      store: false,
      input: [
        {
          role: "developer",
          content: developerPrompt,
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Question:\n${prompt}\n\nContext JSON:\n${JSON.stringify(context)}`,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: schema.name,
          strict: true,
          schema: schema.schema,
        },
      },
    }),
  });

  if (!apiResponse.ok) {
    const errorText = await apiResponse.text();
    throw new Error(`OpenAI request failed: ${apiResponse.status} ${errorText}`);
  }

  const payload = (await apiResponse.json()) as unknown;
  return extractJsonPayload(payload) as T;
}

export async function askOpenAiPortfolio(
  context: PortfolioCopilotContext,
  prompt: string,
): Promise<PortfolioChatResponse> {
  const response = await callOpenAiJson<PortfolioChatResponse>({
    prompt,
    scope: "portfolio",
    context,
  });

  return {
    ...response,
    disclaimer:
      response.disclaimer ||
      "Based on the current application dataset. Draft guidance only. Human review required.",
    humanReviewNote:
      response.humanReviewNote ||
      "Draft guidance only. Human review required before operational action.",
  };
}

export async function askOpenAiApplication(
  context: ApplicationCopilotContext,
  prompt: string,
): Promise<FileChatResponse> {
  const response = await callOpenAiJson<FileChatResponse>({
    prompt,
    scope: "application",
    context,
  });

  return {
    ...response,
    disclaimer:
      response.disclaimer ||
      "Based on the current application dataset. Draft guidance only. Human review required.",
    humanReviewNote:
      response.humanReviewNote ||
      "Draft guidance only. Human review required before customer or lending action.",
  };
}

export function getConfiguredCopilotMode(): CopilotMode {
  return getCopilotConfig().mode;
}
