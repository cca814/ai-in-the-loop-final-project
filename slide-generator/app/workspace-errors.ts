export type ReportErrorCode =
  | 'project_mismatch'
  | 'history_truncated'
  | 'empty_report'
  | 'empty_slides'
  | 'not_found'
  | 'invalid_response'
  | 'not_configured'
  | 'invalid_model_output'
  | 'invalid_report'
  | 'invalid_request'
  | 'request_too_large'
  | 'invalid_slides'
  | 'render_not_configured'
  | 'render_busy'
  | 'render_failed'
  | 'popup_blocked'
  | 'unavailable'
  | 'rate_limited'
  | 'authentication_failed'
  | 'billing_error'
  | 'permission_denied'
  | 'report_changed';

// Adapters expose a known code, never a provider response or arbitrary message.
export class ReportError extends Error {
  readonly code: ReportErrorCode;

  constructor(code: ReportErrorCode) {
    super(code);
    this.code = code;
    this.name = 'ReportError';
  }
}

export const errorMessages: Record<ReportErrorCode, string> = {
  project_mismatch: 'The returned State does not match the selected project.',
  history_truncated: 'This project has more than 200 States. The current history API cannot load the complete timeline.',
  empty_report: 'No report was returned. Your current draft has been kept.',
  empty_slides: 'No slide source was returned. Your current source has been kept.',
  not_found: 'No current State is available for this project.',
  invalid_response: 'The server returned incomplete or inconsistent data. Your current content has been kept.',
  not_configured: 'The AI provider is not configured on the server. Check LLM_PROVIDER and that provider\'s API key and model.',
  invalid_model_output: 'The model output failed validation. Your current content has been kept. Try again or simplify the brief.',
  invalid_report: 'Each report page needs a title and Speaker Notes. HTML, executable expressions and code fences are not supported.',
  invalid_request: 'The request is invalid. Load the project again and use a brief of at most 4,000 characters.',
  request_too_large: 'The request is too large. Select fewer States or shorten the brief or report. Your draft has been kept.',
  invalid_slides: 'The slide source is invalid or contains unsupported syntax. Generate it again from the report.',
  render_not_configured: 'Presentation export is not configured on the server yet.',
  render_busy: 'The presentation renderer is busy. Please try again shortly.',
  render_failed: 'Presentation export failed. Your report and slide source have been kept.',
  popup_blocked: 'Allow pop-ups for this site, then open the presentation again.',
  unavailable: 'The service is unavailable. Please try again later.',
  rate_limited: 'The service is busy. Please wait before trying again.',
  authentication_failed: 'The AI provider rejected the server\'s API key. Ask the maintainer to check it. Your current content has been kept.',
  billing_error: 'The AI provider account has no credit left. Ask the maintainer to check its billing. Your current content has been kept.',
  permission_denied: 'The server\'s API key may not use this model. Ask the maintainer to check the key and the model. Your current content has been kept.',
  report_changed: 'The report changed while the slides were being made. Make the slides again.',
};
