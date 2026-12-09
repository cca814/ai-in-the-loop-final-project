import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { GenerateReportInput, WorkspaceState } from '../app/workspace-types.ts';

// The optional browser package is external; this is the routing surface used below.
type InterceptedRoute = {
  request(): { url(): string; postDataJSON(): GenerateReportInput };
  fulfill(options: { contentType?: string; body: string; status?: number }): Promise<void>;
};

const baseURL = process.env.TIMELINE_TEST_URL;
const fixture: WorkspaceState = JSON.parse(readFileSync(new URL('../schemas/examples/gh-run-1003.json', import.meta.url), 'utf8'));

// Optional browser tooling stays outside application dependencies. All API calls
// are intercepted: this suite never reads Firebase/Blob or calls a paid model.
test('timeline UI regressions', { skip: !baseURL }, async () => {
  const { chromium } = createRequire(import.meta.url)(process.env.TIMELINE_PLAYWRIGHT_PATH || 'playwright-core');
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors: string[] = [];
    page.on('pageerror', (error: Error) => errors.push(error.message));
    page.on('dialog', (dialog: { accept(): Promise<void> }) => dialog.accept());
    const states = Array.from({ length: 200 }, (_, index) => ({
      ...fixture, event_id: `timeline-${index}`, content: `State content ${index}`,
      updated_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      pull_request: { ...fixture.pull_request, number: index + 1, title: `Change ${index}` },
    }));
    let truncated = false;
    let oversized = false;
    let failDetails = false;
    const generated: GenerateReportInput[] = [];
    await page.route('**/api/**', (route: InterceptedRoute) => {
      const path = new URL(route.request().url()).pathname;
      const json = (data: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
      if (path === '/api/projects') return json({ projects: [{ id: fixture.project_id, name: fixture.project_name }] });
      if (path.endsWith('/state')) return json(states.at(-1));
      if (path.endsWith('/states')) return json({ project_id: fixture.project_id, truncated, snapshots: states });
      if (path === '/api/reports/generate') {
        generated.push(route.request().postDataJSON());
        return json({ report: '# Generated report' });
      }
      const state = states.find(state => path.endsWith('/states/' + state.event_id));
      if (state) {
        if (failDetails) return route.fulfill({ status: 500, body: 'Test read failure' });
        return json(oversized ? { ...state, content: '漢'.repeat(200_000) } : state);
      }
      return route.fulfill({ status: 500, body: 'Unexpected test request' });
    });

    assert.ok(baseURL);
    await page.goto(baseURL);
    await page.getByRole('combobox', { name: 'Available projects' }).selectOption(fixture.project_id);
    const load = page.getByRole('button', { name: 'Load project', exact: true });
    await load.click();
    const slider = page.getByRole('slider', { name: 'Report period' });
    await slider.waitFor();
    assert.equal(await slider.inputValue(), '199');

    // A manually entered report has no generated range to become stale.
    const draft = page.locator('#report-markdown');
    await draft.fill('# Manual report');
    assert.equal(await page.getByLabel('I have reviewed the report', { exact: true }).isDisabled(), false);
    assert.equal(await page.locator('.reports-stale').count(), 0);

    // Every node remains distinct; keyboard selection scrolls into view.
    assert.equal(await page.locator('.reports-timelineNode').count(), states.length);
    const points = await page.locator('.reports-timelineNode').evaluateAll((nodes: Element[]) => nodes.slice(0, 2).map(node => ({
      x: node.getBoundingClientRect().x, width: node.getBoundingClientRect().width,
    })));
    assert.ok(points[1].x - points[0].x > points[0].width);
    await slider.focus();
    await page.keyboard.press('Home');
    assert.equal(await slider.inputValue(), '0');
    assert.ok(await page.locator('.reports-timelineScroll').evaluate((element: HTMLElement) => element.scrollLeft < 25));
    assert.match(await page.getByRole('tooltip').innerText(), /PR #1: Change 0/);
    await page.getByRole('button', { name: 'Regenerate report', exact: true }).click();
    await page.getByText('Report generated. Please review its content.', { exact: true }).waitFor();
    assert.deepEqual(generated[0].states.map(state => state.event_id), states.map(state => state.event_id));
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByLabel('I have reviewed the report', { exact: true }).isDisabled(), true);

    // Expanding a State is read-only; content failure and retry stay local.
    await page.getByText('Project details (199 States)', { exact: true }).click();
    const detail = page.locator('.reports-stateDetails').first();
    failDetails = true;
    await detail.locator('summary').click();
    await detail.getByRole('alert').waitFor();
    failDetails = false;
    await detail.getByRole('button', { name: 'Retry', exact: true }).click();
    await detail.locator('pre').waitFor();
    assert.equal(await detail.locator('pre').innerText(), 'State content 1');
    assert.equal(await draft.inputValue(), '# Generated report');

    // Excessive content never reaches the model, and the draft is retained.
    oversized = true;
    await page.getByRole('button', { name: 'Regenerate report', exact: true }).click();
    await page.locator('.reports-error').waitFor();
    assert.equal(generated.length, 1);
    assert.equal(await draft.inputValue(), '# Generated report');

    // A truncated history still permits a latest-only report.
    truncated = true;
    oversized = false;
    await load.click();
    await page.getByText('Only the latest State is available', { exact: false }).waitFor();
    assert.equal(await slider.isDisabled(), true);
    await page.getByRole('button', { name: 'Generate report', exact: true }).click();
    await page.getByText('Report generated. Please review its content.', { exact: true }).waitFor();
    assert.deepEqual(generated[1].states.map(state => state.event_id), [states[states.length - 1].event_id]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
