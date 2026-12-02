import { getAIErrorCode } from "@/lib/ai/errors";
import getAIClient from "@/lib/ai/index.ts";
import { defaultBrief, systemPrompt } from "@/lib/reports/prompt.ts";

export async function POST(request: Request) {
  const { states, brief } = await request.json();

  const userPrompt = brief ? brief : defaultBrief;

  try {
    const ai = getAIClient();
    const report = await ai.generateText({
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: JSON.stringify({ states, userPrompt }),
        },
      ],
      signal: request.signal,
    });

    return Response.json({ report });
  } catch (error) {
    const code = getAIErrorCode(error);
    if (!code) throw error;

    console.error(`[ai:${code}]`, error);
    return Response.json(
      { error: code },
      { status: code === "rate_limited" ? 429 : 500 },
    );
  }
}
