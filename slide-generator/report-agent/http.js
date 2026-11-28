import { generateReport } from './index.js';
import { createClient } from './llm.js';
import { StateInputError } from './state.js';
import { ConfigurationError, ModelOutputError, ProviderError } from './errors.js';
import { createOperation, readRequestJson, OperationError } from './operation.js';

const headers = { 'Cache-Control': 'no-store' };
export function errorResponse(error) {
  if (error instanceof StateInputError || error instanceof SyntaxError) return Response.json({ error: 'invalid_request' }, { status: 400, headers });
  if (error instanceof ConfigurationError) return Response.json({ error: 'not_configured' }, { status: 503, headers });
  if (error instanceof ProviderError) return Response.json({ error: error.status === 429 ? 'rate_limited' : 'provider_unavailable' }, { status: error.status === 429 ? 429 : 502, headers });
  if (error instanceof ModelOutputError) return Response.json({ error: 'invalid_model_output' }, { status: 502, headers });
  if (error instanceof OperationError) {
    const large = ['REQUEST_TOO_LARGE', 'CONTEXT_TOO_LARGE'].includes(error.code);
    return Response.json({ error: large ? 'request_too_large' : 'operation_timeout' }, { status: large ? 413 : 504, headers });
  }
  return Response.json({ error: 'operation_failed' }, { status: 500, headers });
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

export function reportHandler({ complete } = {}) {
  return async request => {
    if (!sameOrigin(request)) return Response.json({ error: 'cross_origin_request' }, { status: 403, headers });
    try {
      if (!request.body) throw new StateInputError('Missing body.');
      const body = await readRequestJson(request, 800_000);
      if (!body || Object.keys(body).some(key => !['states', 'brief'].includes(key)) ||
          typeof body.brief !== 'string' || body.brief.length > 4000) throw new StateInputError('Invalid request.');
      const operation = createOperation({ signal: request.signal, maxCalls: 2 });
      let client = complete;
      // generateReport validates States before this lazy client is configured or called.
      const call = operation.wrap(messages => {
        client ??= createClient({ signal: operation.signal });
        return client(messages);
      });
      const report = await generateReport(body.states, { complete: call, focus: body.brief });
      return Response.json({ report }, { headers });
    } catch (error) { return errorResponse(error); }
  };
}
