import { NextResponse } from "next/server";
import { MAX_INPUT_CHARS } from "@/lib/schemas";

export async function GET() {
  const llmConfigured = Boolean(process.env.LLM_API_KEY?.trim());
  const modelConfigured = Boolean(process.env.LLM_MODEL?.trim());

  return NextResponse.json(
    {
      ok: true,
      llm_configured: llmConfigured,
      model_configured: modelConfigured,
      max_input_chars: MAX_INPUT_CHARS,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
