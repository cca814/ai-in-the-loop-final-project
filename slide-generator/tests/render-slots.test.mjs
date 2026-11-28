import test from 'node:test';
import assert from 'node:assert/strict';
import { withRenderSlot, RenderBusyError } from '../slide-export/runtime.js';

test('only one render runs at a time; success, failure and cancellation release the slot', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const first = withRenderSlot(() => gate);
  await assert.rejects(withRenderSlot(async () => 'second'), RenderBusyError);
  release('done');
  assert.equal(await first, 'done');
  await assert.rejects(withRenderSlot(async () => { throw new Error('failed'); }), /failed/);
  const controller = new AbortController();
  await assert.rejects(withRenderSlot(async () => { controller.abort(); }, { signal: controller.signal }),
    error => error.code === 'OPERATION_CANCELLED');
  await assert.rejects(withRenderSlot(async () => 'never', { signal: controller.signal }),
    error => error.code === 'OPERATION_CANCELLED');
  assert.equal(await withRenderSlot(async () => 'available'), 'available');
});
