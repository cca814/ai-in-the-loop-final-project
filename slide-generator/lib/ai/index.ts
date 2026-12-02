// lib/ai/index.ts
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, type LanguageModel } from "ai";
import type { AIProvider } from "./type";
import { AIConfigurationError } from "./errors";

let client: AIProvider | undefined;

export default function getAIClient(): AIProvider {
  if (client) return client;

  const provider = process.env.LLM_PROVIDER ?? "gemini";
  let languageModel: LanguageModel;

  switch (provider) {
    case "gemini": {
      const apiKey = process.env.GEMINI_API_KEY;
      const model = process.env.GEMINI_MODEL;

      if (!apiKey || !model) {
        throw new AIConfigurationError(
          "Missing GEMINI_API_KEY or GEMINI_MODEL",
        );
      }

      languageModel = createGoogleGenerativeAI({ apiKey })(model);
      break;
    }

    case "claude": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      const model = process.env.CLAUDE_MODEL;

      if (!apiKey || !model) {
        throw new AIConfigurationError(
          "Missing ANTHROPIC_API_KEY or CLAUDE_MODEL",
        );
      }

      languageModel = createAnthropic({ apiKey })(model);
      break;
    }

    default:
      throw new AIConfigurationError(`Unsupported AI provider: ${provider}`);
  }

  client = {
    async generateText({ system, messages, signal }) {
      const { text, finishReason } = await generateText({
        model: languageModel,
        system,
        messages,
        abortSignal: signal,
        maxOutputTokens: 16383,
      });

      if (finishReason !== "stop") {
        throw new Error(`AI did not complete its response: ${finishReason}`);
      }
      if (!text.trim()) {
        throw new Error("AI returned empty content");
      }

      return text;
    },
  };

  return client;
}
