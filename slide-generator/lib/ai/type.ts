export type GenerateTextInput = {
  system?: string;
  messages: {
    role: "user" | "assistant";
    content: string;
  }[];
  signal?: AbortSignal;
};

export interface AIProvider {
  generateText(input: GenerateTextInput): Promise<string>;
}
