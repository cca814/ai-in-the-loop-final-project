import { APICallError, RetryError } from "ai";

export class AIConfigurationError extends Error {
  name = "AIConfigurationError";
}

export function getAIErrorCode(error: unknown) {
  if (error instanceof AIConfigurationError) return "not_configured";

  const apiError = RetryError.isInstance(error) ? error.lastError : error;
  if (!APICallError.isInstance(apiError)) return undefined;

  switch (apiError.statusCode) {
    case 401:
      return "authentication_failed";
    case 402:
      return "billing_error";
    case 403:
      return "permission_denied";
    case 429:
      return "rate_limited";
    case 400: {
      const data = apiError.data as
        | {
            error?: { details?: { reason?: string }[] };
          }
        | undefined;
      const details = data?.error?.details;
      if (
        (Array.isArray(details) &&
          details.some(
            (detail) =>
              detail?.reason === "API_KEY_INVALID" ||
              detail?.reason === "API_KEY_EXPIRED",
          )) ||
        /API key (?:not valid|expired)/i.test(apiError.message)
      ) {
        return "authentication_failed";
      }
      if (/credit balance is too low/i.test(apiError.message)) {
        return "billing_error";
      }
      return undefined;
    }
    default:
      return undefined;
  }
}
