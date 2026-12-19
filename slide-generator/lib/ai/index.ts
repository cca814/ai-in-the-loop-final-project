// lib/ai/index.ts
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, Output, type LanguageModel } from "ai";
import type { AIProvider } from "./type.ts";
import { AIConfigurationError } from "./errors.ts";

let client: AIProvider | undefined;

export default function getAIClient(): AIProvider {
  if (client) return client;

  const provider = process.env.LLM_PROVIDER ?? "google";
  let languageModel: LanguageModel;

  switch (provider) {
    case "google": {
      const apiKey = process.env.GOOGLE_API_KEY;
      const model = process.env.GOOGLE_MODEL;

      if (!apiKey || !model) {
        throw new AIConfigurationError(
          "Missing GOOGLE_API_KEY or GOOGLE_MODEL",
        );
      }

      languageModel = createGoogleGenerativeAI({ apiKey })(model);
      break;
    }

    case "anthropic": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      const model = process.env.ANTHROPIC_MODEL;

      if (!apiKey || !model) {
        throw new AIConfigurationError(
          "Missing ANTHROPIC_API_KEY or ANTHROPIC_MODEL",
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

    async generateObject({ system, messages, signal, schema, schemaName, schemaDescription }) {
      // Throws NoObjectGeneratedError when the output does not match the schema.
      const { output } = await generateText({
        model: languageModel,
        system,
        messages,
        output: Output.object({ schema, name: schemaName, description: schemaDescription }),
        abortSignal: signal,
        maxOutputTokens: 16383,
      });
      return output;
    },
  };

  return client;
}
