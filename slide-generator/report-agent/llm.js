import { OperationError } from './operation.js';
import { ConfigurationError, ModelOutputError, ProviderError } from './errors.js';

export function createClient({
  provider = process.env.LLM_PROVIDER || 'gemini', apiKey, model,
  fetchImpl = fetch, signal, maxRetries = 2, timeoutMs = 45_000,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  if (provider !== 'gemini') throw new ConfigurationError('Only Gemini is supported for now.');
  apiKey ??= process.env.GEMINI_API_KEY;
  model ??= process.env.GEMINI_MODEL;
  if (!apiKey || !model) throw new ConfigurationError('Set GEMINI_API_KEY and GEMINI_MODEL.');
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 4 || !Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new ConfigurationError('Invalid retry or timeout settings');

  async function post(url, options) {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new OperationError('OPERATION_CANCELLED');
      let response;
      try {
        const timeout = AbortSignal.timeout(timeoutMs);
        response = await fetchImpl(url, {
          ...options, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      } catch (error) {
        if (signal?.aborted) throw new OperationError('OPERATION_CANCELLED');
        // A timeout/network failure may have reached the provider. Do not
        // automatically duplicate it; retry only explicit transient HTTP errors.
        throw new ProviderError(null, attempt + 1, ['TimeoutError', 'AbortError'].includes(error.name) ? 'timeout' : 'network');
      }
      if (response.ok) {
        try { return await response.json(); }
        catch (error) {
          if (['TimeoutError', 'AbortError'].includes(error.name)) throw new ProviderError(null, attempt + 1, 'timeout');
          throw new ModelOutputError('Provider returned invalid JSON', 'PROVIDER_RESPONSE_INVALID');
        }
      }
      // Release a failed response without reading or logging its body.
      try { await response.body?.cancel(); } catch { /* Already closed. */ }
      if (![500, 502, 503, 504].includes(response.status) || attempt >= maxRetries) throw new ProviderError(response.status, attempt + 1);
      const header = response.headers?.get('retry-after');
      const retryAfter = header ? (/^\d+(\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : NaN;
      if (Number.isFinite(retryAfter) && retryAfter > 10_000) throw new ProviderError(response.status, attempt + 1);
      const delay = Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : 1000 * 2 ** attempt;
      if (signal) {
        let listener;
        try {
          await Promise.race([
            sleep(delay),
            new Promise((_, reject) => {
              listener = () => reject(new OperationError('OPERATION_CANCELLED'));
              signal.addEventListener('abort', listener, { once: true });
              if (signal.aborted) listener();
            }),
          ]);
        } finally { if (listener) signal.removeEventListener('abort', listener); }
      } else await sleep(delay);
    }
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new ConfigurationError('GEMINI_MODEL must be a model ID');
  return async (messages) => {
    if (!Array.isArray(messages) || messages.some(message => !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string')) throw new Error('Unsupported Gemini message');
    const system = messages.filter(message => message.role === 'system').map(message => ({ text: message.content }));
    const contents = messages.filter(message => message.role !== 'system').map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] }));
    const result = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(system.length ? { systemInstruction: { parts: system } } : {}), contents, generationConfig: { responseMimeType: 'application/json' } })
    });
    if (!result || typeof result !== 'object' || !Array.isArray(result.candidates)) {
      throw new ModelOutputError('Provider returned invalid response structure', 'PROVIDER_RESPONSE_INVALID');
    }
    const candidate = result.candidates[0];
    if (candidate?.finishReason !== 'STOP') throw new ModelOutputError('Gemini did not complete its response', 'PROVIDER_RESPONSE_INCOMPLETE');
    const parts = candidate.content?.parts;
    if (!Array.isArray(parts) || parts.some(part => !part || typeof part !== 'object' || Array.isArray(part))) {
      throw new ModelOutputError('Provider returned invalid response parts', 'PROVIDER_RESPONSE_INVALID');
    }
    const content = parts.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('');
    if (!content) throw new ModelOutputError('LLM returned no content', 'PROVIDER_RESPONSE_EMPTY');
    return content;
  };
}
