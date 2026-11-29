import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../report-agent/llm.js';
import { ModelOutputError } from '../report-agent/errors.js';
import { errorResponse } from '../report-agent/http.js';
const settings = { provider: 'gemini', apiKey: 'test-key-not-a-secret', model: 'test-model', sleep: async () => {} };
const result = text => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
test('Gemini transports system/user messages with JSON mode', async () => {
  const complete = createClient({ ...settings, fetchImpl: async (url, options) => {
    assert.ok(url.endsWith('/test-model:generateContent'));
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.systemInstruction.parts[0].text, 'rules');
    assert.equal(body.contents[0].role, 'user');
    assert.equal(options.headers['x-goog-api-key'], settings.apiKey);
    return result('{"pages":[]}');
  } });
  assert.equal(await complete([{ role: 'system', content: 'rules' }, { role: 'user', content: 'data' }]), '{"pages":[]}');
});
test('other providers and invalid model IDs fail before network', () => {
  for (const provider of ['groq', 'openai', 'claude']) assert.throws(() => createClient({ ...settings, provider }));
  assert.throws(() => createClient({ ...settings, model: '../invalid' }));
});
test('503 retries are bounded, 429 is returned without repeated charges', async () => {
  let calls = 0;
  const complete = createClient({ ...settings, fetchImpl: async () => ++calls < 3 ? new Response('', { status: 503 }) : result('{}') });
  await complete([{ role: 'user', content: 'data' }]);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(createClient({ ...settings, fetchImpl: async () => { calls++; return new Response('private', { status: 429 }); } })([]), error => error.status === 429 && !error.message.includes('private'));
  assert.equal(calls, 1);
});
test('incomplete output and network failures are rejected without retry', async () => {
  await assert.rejects(createClient({ ...settings, fetchImpl: async () => Response.json({ candidates: [{ finishReason: 'MAX_TOKENS' }] }) })([]));
  let calls = 0;
  await assert.rejects(createClient({ ...settings, fetchImpl: async () => { calls++; throw new Error('private'); } })([]));
  assert.equal(calls, 1);
});

test('malformed provider structures become model errors and HTTP 502 without retries', async () => {
  for (const payload of [null, [], {}, { candidates: {} },
    { candidates: [null] },
    { candidates: [{ finishReason: 'STOP', content: { parts: {} } }] },
    { candidates: [{ finishReason: 'STOP', content: { parts: [null] } }] },
    { candidates: [{ finishReason: 'STOP', content: { parts: ['text'] } }] },
    { candidates: [{ finishReason: 'STOP', content: { parts: [[]] } }] }]) {
    let calls = 0;
    const complete = createClient({ ...settings, fetchImpl: async () => { calls++; return Response.json(payload); } });
    await assert.rejects(complete([{ role: 'user', content: 'data' }]), error => {
      assert.ok(error instanceof ModelOutputError);
      assert.equal(errorResponse(error).status, 502);
      return true;
    });
    assert.equal(calls, 1);
  }
});
