// A browser/request-size guard, not an estimate of a provider's token budget.
export const MAX_REPORT_INPUT_BYTES = 1_000_000;

export function jsonByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

// Return a validation result; the caller decides how to report the error.
export function checkReportInputSize(input: number | object): "request_too_large" | null {
  const bytes = typeof input === "number" ? input : jsonByteLength(input);
  if (bytes > MAX_REPORT_INPUT_BYTES) {
    return "request_too_large";
  }
  return null;
}
