import { NextResponse } from "next/server";
import { runDeterministicFallback } from "@/lib/fallback-analyzer";
import {
  AnalyzeDraftResponseSchema,
  AnalyzeRequestSchema,
  MAX_INPUT_CHARS,
  type AnalyzeApiResponse,
  type AnalyzeDraftResponse,
  type FallbackReason,
} from "@/lib/schemas";

const SYSTEM_PROMPT = `You are Verba, a strict scope-verification analyst for software and digital product teams.
Analyze the client's raw message and extract ONLY what is genuinely stated. Never invent features, timelines, or acceptance criteria.

Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):
{
  "requirements": [
    {
      "title": "Short requirement name",
      "category": "Category (e.g. Core Features, Design & UX, Payments, Integrations, Timeline, Content & Assets, Quality & Sign-off)",
      "status": "Confirmed" | "Unclear" | "Missing",
      "quote": "Exact verbatim substring copied character-for-character from the client message, or empty string if Missing",
      "note": "Brief explanation of why this is Confirmed, Unclear, or Missing"
    }
  ],
  "brief": {
    "goal": "Project goal or 'To be confirmed' if not stated",
    "target_users": "Target audience or 'To be confirmed' if not stated",
    "scope": "Confirmed scope summary or 'To be confirmed' if not stated",
    "deliverables": ["Concrete deliverable 1", "..."] or ["To be confirmed"],
    "timeline": "Explicit timeline/date or 'To be confirmed' if not stated (note: 'ASAP' or 'soon' is NOT a confirmed timeline — use 'To be confirmed')",
    "content_ownership": "Who provides copy/assets or 'To be confirmed' if not stated",
    "acceptance_criteria": "Measurable sign-off criteria or 'To be confirmed' if not stated"
  },
  "client_questions": [
    {
      "priority": "High" | "Medium" | "Low",
      "question": "Specific clarification question for the client",
      "reason": "Why resolving this prevents scope creep or rework"
    }
  ]
}

Rules:
1. Every "Confirmed" or "Unclear" item MUST include an exact verbatim "quote" copied from the user's message.
2. Any brief field not explicitly stated MUST be strictly "To be confirmed".
3. Order client_questions by priority (High first, then Medium, then Low).`;

class UpstreamHttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`Upstream LLM HTTP ${status}`);
    this.name = "UpstreamHttpError";
    this.status = status;
  }
}

class InvalidLlmResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidLlmResponseError";
  }
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(withoutFences);
  } catch {
    const firstBrace = withoutFences.indexOf("{");
    const lastBrace = withoutFences.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new InvalidLlmResponseError("Malformed JSON in LLM completion.");
      }
    }
    throw new InvalidLlmResponseError("LLM completion did not contain JSON.");
  }
}

function normalizeBriefFields(draft: AnalyzeDraftResponse): AnalyzeDraftResponse {
  const cleanField = (val: string): string =>
    val.trim().length > 0 ? val.trim() : "To be confirmed";

  return {
    ...draft,
    brief: {
      goal: cleanField(draft.brief.goal),
      target_users: cleanField(draft.brief.target_users),
      scope: cleanField(draft.brief.scope),
      deliverables:
        draft.brief.deliverables.length > 0
          ? draft.brief.deliverables
          : ["To be confirmed"],
      timeline: cleanField(draft.brief.timeline),
      content_ownership: cleanField(draft.brief.content_ownership),
      acceptance_criteria: cleanField(draft.brief.acceptance_criteria),
    },
  };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsedRequest = AnalyzeRequestSchema.safeParse(body);
  if (!parsedRequest.success) {
    return NextResponse.json(
      {
        error:
          parsedRequest.error.issues[0]?.message ??
          `Invalid request payload (max ${MAX_INPUT_CHARS.toLocaleString()} characters).`,
      },
      { status: 400 }
    );
  }

  const { text } = parsedRequest.data;
  const apiKey = process.env.LLM_API_KEY?.trim() ?? "";
  const baseUrl = (
    process.env.LLM_BASE_URL?.trim() || "https://api.prod.adaptionlabs.ai/api/v1"
  ).replace(/\/+$/, "");
  const model = process.env.LLM_MODEL?.trim() || "deepseek-v4.1-flash-1017";

  if (!apiKey) {
    const responsePayload: AnalyzeApiResponse = {
      mode: "fallback",
      model: "deterministic-local-v1",
      fallback_reason: "no_api_key",
      draft: runDeterministicFallback(text),
    };
    return NextResponse.json(responsePayload, { status: 200 });
  }

  try {
    const upstreamResponse = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Client message:\n"""\n${text}\n"""`,
          },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!upstreamResponse.ok) {
      throw new UpstreamHttpError(upstreamResponse.status);
    }

    let completion: {
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      completion = (await upstreamResponse.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
    } catch {
      throw new InvalidLlmResponseError("Upstream returned non-JSON payload.");
    }

    const content = completion.choices?.[0]?.message?.content;
    if (!content) {
      throw new InvalidLlmResponseError("Upstream returned empty content.");
    }

    const rawJson = extractJsonObject(content);
    const validated = AnalyzeDraftResponseSchema.safeParse(rawJson);
    if (!validated.success) {
      throw new InvalidLlmResponseError("LLM JSON failed schema validation.");
    }

    const responsePayload: AnalyzeApiResponse = {
      mode: "ai",
      model,
      draft: normalizeBriefFields(validated.data),
    };
    return NextResponse.json(responsePayload, { status: 200 });
  } catch (err) {
    let fallbackReason: FallbackReason = "upstream_error";
    let statusCode = "N/A";
    let errorType = "UnknownError";

    if (err instanceof InvalidLlmResponseError) {
      fallbackReason = "invalid_response";
      errorType = err.name;
    } else if (err instanceof UpstreamHttpError) {
      fallbackReason = "upstream_error";
      statusCode = String(err.status);
      errorType = err.name;
    } else if (err instanceof Error) {
      fallbackReason = "upstream_error";
      errorType = err.name || "Error";
    }

    console.warn(
      `[Verba /api/analyze] Falling back to offline mode (reason=${fallbackReason}, http_status=${statusCode}, error_type=${errorType})`
    );

    const responsePayload: AnalyzeApiResponse = {
      mode: "fallback",
      model: "deterministic-local-v1",
      fallback_reason: fallbackReason,
      draft: runDeterministicFallback(text),
    };
    return NextResponse.json(responsePayload, { status: 200 });
  }
}
