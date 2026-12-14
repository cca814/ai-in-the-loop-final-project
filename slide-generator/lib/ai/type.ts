import type { z } from "zod";

export type GenerateTextInput = {
  system?: string;
  messages: {
    role: "user" | "assistant";
    content: string;
  }[];
  signal?: AbortSignal;
};

export type GenerateObjectInput<T> = GenerateTextInput & {
  schema: z.ZodType<T>;
  // A name and description help some providers follow the schema.
  schemaName?: string;
  schemaDescription?: string;
};

export interface AIProvider {
  generateText(input: GenerateTextInput): Promise<string>;
  // Resolves to an object that matches the schema. Rejects with
  // NoObjectGeneratedError (from "ai") when the model's output does not.
  generateObject<T>(input: GenerateObjectInput<T>): Promise<T>;
}
