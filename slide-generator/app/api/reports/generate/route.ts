import getAIClient from "@/lib/ai/index.ts";
import { defaultBrief, systemPrompt } from "@/lib/reports/prompt.ts";

export async function POST(request: Request) {
  const { states, brief } = await request.json();

  const userPrompt = brief ? brief : defaultBrief;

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
}
