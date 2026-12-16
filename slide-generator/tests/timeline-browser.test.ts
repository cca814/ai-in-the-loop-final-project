import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { WorkspaceState } from '../app/workspace-types.ts';
import { errorMessages } from '../app/workspace-errors.ts';

// Drives the web page in a real browser. Every API call and the /slides page are
// intercepted, so this suite never reads Firebase or Blob and never calls a model.
// It runs only when TIMELINE_TEST_URL points at a running server; see TESTING.md.

// The optional browser package stays outside the app's dependencies; these are
// the parts of its API used below.
type Request = { url(): string; method(): string; postDataJSON(): unknown };
type Route = {
  request(): Request;
  fulfill(options: { status?: number; contentType?: string; body?: string | Buffer }): Promise<void>;
};
type Locator = {
  click(): Promise<void>;
  fill(value: string): Promise<void>;
  selectOption(value: string): Promise<unknown>;
  focus(): Promise<void>;
  waitFor(options?: { state?: 'visible' | 'hidden' | 'attached' | 'detached' }): Promise<void>;
  inputValue(): Promise<string>;
  innerText(): Promise<string>;
  isVisible(): Promise<boolean>;
  isDisabled(): Promise<boolean>;
  count(): Promise<number>;
  first(): Locator;
  getAttribute(name: string): Promise<string | null>;
  evaluate<T>(fn: (element: HTMLElement) => T): Promise<T>;
};
type Download = { suggestedFilename(): string };
type Page = {
  goto(url: string): Promise<unknown>;
  on(event: 'pageerror', listener: (error: Error) => void): void;
  on(event: 'dialog', listener: (dialog: { message(): string; accept(): Promise<void> }) => void): void;
  waitForEvent(event: 'download'): Promise<Download>;
  waitForEvent(event: 'popup'): Promise<Page>;
  url(): string;
  keyboard: { press(key: string): Promise<void> };
  locator(selector: string): Locator;
  getByRole(role: string, options?: { name?: string | RegExp; exact?: boolean }): Locator;
  getByText(text: string | RegExp, options?: { exact?: boolean }): Locator;
};
type Context = {
  route(pattern: string, handler: (route: Route) => unknown): Promise<void>;
  newPage(): Promise<Page>;
  close(): Promise<void>;
};
type Browser = {
  newContext(options: { viewport: { width: number; height: number }; acceptDownloads: boolean }): Promise<Context>;
  close(): Promise<void>;
};

const baseURL = process.env.TIMELINE_TEST_URL;
const fixture: WorkspaceState = JSON.parse(
  readFileSync(new URL('../schemas/examples/gh-run-1003.json', import.meta.url), 'utf8'));
const projectId = fixture.project_id;
const projectPath = `/api/projects/${projectId}`;

// 200 States, oldest first, as the States route returns them.
const states: WorkspaceState[] = Array.from({ length: 200 }, (_, index) => ({
  ...fixture,
  event_id: `timeline-${index}`,
  content: `State content ${index}`,
  updated_at: new Date(Date.UTC(2026, 0, 1, index)).toISOString(),
  pull_request: { ...fixture.pull_request, number: index + 1, title: `Change ${index}` },
}));
const snapshot = ({ event_id, updated_at, source_commit_sha, pull_request }: WorkspaceState) =>
  ({ event_id, updated_at, source_commit_sha, pull_request });

type Server = {
  savedReport: string | null;
  hasSlides: boolean;
  truncated: boolean;
  failGenerate: boolean;
  generated: { brief: string; from_event_id: string; to_event_id: string }[];
  saved: string[];
  slideRequests: number;
  exports: string[];
};

type Session = { page: Page; server: Server; dialogs: string[]; errors: string[]; close(): Promise<void> };

let browser: Browser;

// A page whose API answers like the real one, with the project's data in `server`.
async function openPage(initial: Partial<Server> = {}): Promise<Session> {
  const server: Server = {
    savedReport: null, hasSlides: false, truncated: false, failGenerate: false,
    generated: [], saved: [], slideRequests: 0, exports: [], ...initial,
  };
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const json = (route: Route, data: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

  await context.route('**/api/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (path === '/api/projects') {
      return json(route, { projects: [{
        id: projectId, name: fixture.project_name, current_state_id: states.at(-1)!.event_id,
        report: server.savedReport !== null, slide: server.hasSlides,
      }] });
    }
    if (path === `${projectPath}/states`) {
      return json(route, { project_id: projectId, from: null, to: null,
        truncated: server.truncated, snapshots: states.map(snapshot) });
    }
    const state = states.find(state => path === `${projectPath}/states/${state.event_id}`);
    if (state) return json(route, state);

    if (path === `${projectPath}/report/generate` && method === 'POST') {
      // The route answers a provider error with 500 (429 only for rate limits).
      if (server.failGenerate) return json(route, { error: 'authentication_failed' }, 500);
      server.generated.push(request.postDataJSON() as Server['generated'][number]);
      server.savedReport = '# Generated report';
      server.hasSlides = false;
      return json(route, { report: server.savedReport });
    }
    if (path === `${projectPath}/report` && method === 'GET') {
      return server.savedReport === null
        ? json(route, { error: 'report_not_found' }, 404)
        : json(route, { report: server.savedReport });
    }
    if (path === `${projectPath}/report` && method === 'PUT') {
      const { report } = request.postDataJSON() as { report: string };
      server.saved.push(report);
      server.savedReport = report;
      server.hasSlides = false;
      return route.fulfill({ status: 204 });
    }
    if (path === `${projectPath}/slide/generate` && method === 'POST') {
      server.slideRequests += 1;
      server.hasSlides = true;
      return route.fulfill({ status: 204 });
    }
    if (path === `${projectPath}/slide/export`) {
      const format = url.searchParams.get('format') ?? '';
      server.exports.push(format);
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from(format) });
    }
    return route.fulfill({ status: 500, contentType: 'text/plain', body: `Unexpected test request ${method} ${path}` });
  });
  await context.route('**/slides/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Slides</title><h1>Test slides</h1>' }));

  const page = await context.newPage();
  const dialogs: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => {
    dialogs.push(dialog.message());
    return dialog.accept();
  });
  assert.ok(baseURL);
  await page.goto(baseURL);
  return { page, server, dialogs, errors, close: () => context.close() };
}

// Opens "Project & range", which is closed when the page loads, and loads the project.
async function loadProject(page: Page) {
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Available projects' }).selectOption(projectId);
  await button(page, 'Load project').click();
  await page.getByRole('slider', { name: 'Report period' }).waitFor();
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

// Waits for a textarea to hold `expected`; its value is not page text, so getByText cannot see it.
async function waitForValue(field: Locator, expected: string) {
  const deadline = Date.now() + 5000;
  let value = await field.inputValue();
  while (value !== expected && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    value = await field.inputValue();
  }
  assert.equal(value, expected);
}

// Generating a report closes "Project & range"; open it again when needed.
async function openSettings(page: Page) {
  if (!(await button(page, 'Load project').isVisible())) {
    await page.getByRole('button', { name: 'Project & range' }).click();
  }
}

describe('web page in a browser', { skip: !baseURL && 'set TIMELINE_TEST_URL to run' }, () => {
  before(async () => {
    const { chromium } = createRequire(import.meta.url)(process.env.TIMELINE_PLAYWRIGHT_PATH || 'playwright-core');
    const channel = process.env.TIMELINE_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
    browser = await chromium.launch({ channel, headless: true });
  });
  after(() => browser?.close());

  test('the timeline selects a range from any start to the latest State', async () => {
    const { page, errors, close } = await openPage();
    try {
      assert.equal(await button(page, 'Load project').isVisible(), false, 'settings start closed');
      await loadProject(page);
      const slider = page.getByRole('slider', { name: 'Report period' });
      assert.equal(await slider.inputValue(), '199', 'starts at the latest State');
      await page.getByText('PR #200 - #200 · 1 states', { exact: true }).waitFor();

      // Keyboard selection moves the start, scrolls it into view and names the PR.
      await slider.focus();
      await page.keyboard.press('Home');
      assert.equal(await slider.inputValue(), '0');
      await page.getByText('PR #1 - #200 · 200 states', { exact: true }).waitFor();
      assert.match(await page.getByRole('tooltip').innerText(), /PR #1: Change 0/);
      const scrollLeft = await slider.evaluate(input => {
        let element = input.parentElement;
        while (element && element.scrollWidth <= element.clientWidth) element = element.parentElement;
        return element ? element.scrollLeft : -1;
      });
      assert.ok(scrollLeft >= 0 && scrollLeft < 25, `scrolled to the start, got ${scrollLeft}`);
      await page.keyboard.press('ArrowRight');
      assert.equal(await slider.inputValue(), '1');

      // State details list the selected range and open one State read-only.
      await page.getByText('View state details', { exact: true }).click();
      await page.getByRole('button', { name: /^PR # 2(?!\d)/ }).click();
      await page.getByText('Raw state', { exact: true }).waitFor();
      await page.getByText('State content 1', { exact: true }).waitFor();
      await button(page, 'Close').click();
      await page.getByText('Raw state', { exact: true }).waitFor({ state: 'hidden' });
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });

  test('a truncated history loads all 200 States, and its latest State ends the range', async () => {
    const { page, server, errors, close } = await openPage({ truncated: true });
    try {
      await loadProject(page);
      // Next.js adds an empty route announcer with role="alert"; the page's own alerts are errors.
      assert.equal(await page.locator('[role=alert]:not(#__next-route-announcer__)').count(), 0, 'no error is shown');

      // The route returns the newest 200 States. Every one of them can start the range;
      // the old fallback for a truncated history offered only the latest State.
      await page.getByRole('slider', { name: 'Report period' }).focus();
      await page.keyboard.press('Home');
      await page.getByText('PR #1 - #200 · 200 states', { exact: true }).waitFor();
      await button(page, 'Generate Report').click();
      await page.locator('#report-markdown').waitFor();
      assert.equal(server.generated[0].from_event_id, states[0].event_id);
      assert.equal(server.generated[0].to_event_id, states.at(-1)!.event_id);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });

  test('a report is generated, edited, saved and turned into slides', async () => {
    const { page, server, dialogs, errors, close } = await openPage();
    try {
      await page.getByText('No report currently', { exact: false }).waitFor();
      await loadProject(page);
      await page.getByRole('slider', { name: 'Report period' }).focus();
      await page.keyboard.press('Home');

      // The browser sends the brief and the ends of the range; the server reads the States.
      const brief = page.locator('textarea:not(#report-markdown)');
      await brief.fill('For the course staff, three pages.');
      await button(page, 'Generate Report').click();
      const editor = page.locator('#report-markdown');
      await editor.waitFor();
      await waitForValue(editor, '# Generated report');
      assert.deepEqual(server.generated, [{
        brief: 'For the course staff, three pages.',
        from_event_id: states[0].event_id,
        to_event_id: states.at(-1)!.event_id,
      }]);

      // An unchanged report is not saved again.
      await button(page, 'Continue to presentation').click();
      await page.getByText('No slides generated yet', { exact: true }).waitFor();
      assert.deepEqual(server.saved, []);
      assert.equal(await button(page, 'Open web preview').isDisabled(), true);

      // An edited report is saved when the user continues.
      await button(page, 'Back to report').click();
      await editor.fill('# Edited report');
      await button(page, 'Continue to presentation').click();
      await page.getByText('No slides generated yet', { exact: true }).waitFor();
      assert.deepEqual(server.saved, ['# Edited report']);

      // Slides are generated, previewed, opened and downloaded.
      await button(page, 'Generate slides').click();
      const preview = page.locator('iframe');
      await preview.waitFor();
      assert.equal(await preview.getAttribute('src'), `/slides/${projectId}`);
      assert.equal(server.slideRequests, 1);

      const [popup] = await Promise.all([page.waitForEvent('popup'), button(page, 'Open web preview').click()]);
      assert.equal(new URL(popup.url()).pathname, `/slides/${projectId}`);

      const [pptx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /PowerPoint/ }).click()]);
      assert.equal(pptx.suggestedFilename(), 'slides.pptx');
      const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Portable/ }).click()]);
      assert.equal(zip.suggestedFilename(), 'slides.zip');
      assert.deepEqual(server.exports, ['pptx', 'zip']);

      // The edited report is kept, and generating a new one asks first and drops the slides.
      await button(page, 'Back to report').click();
      assert.equal(await editor.inputValue(), '# Edited report');
      await openSettings(page);
      await button(page, 'Generate Report').click();
      await waitForValue(editor, '# Generated report');
      assert.deepEqual(dialogs, ['Regenerating will replace the current report. Continue?']);
      await button(page, 'Continue to presentation').click();
      await page.getByText('No slides generated yet', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });

  test('loading a project shows its saved report and slides, after asking to replace the current one', async () => {
    const { page, dialogs, errors, close } = await openPage({ savedReport: '# Saved report', hasSlides: true });
    try {
      await loadProject(page);
      const editor = page.locator('#report-markdown');
      await editor.waitFor();
      await waitForValue(editor, '# Saved report');

      await button(page, 'Load project').click();
      await page.getByRole('slider', { name: 'Report period' }).waitFor();
      assert.deepEqual(dialogs, ['Loading a project will clear the current report and slides. Continue?']);

      await button(page, 'Continue to presentation').click();
      assert.equal(await page.locator('iframe').getAttribute('src'), `/slides/${projectId}`);
      assert.equal(await button(page, 'Open web preview').isDisabled(), false);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });

  test('a failed generation shows an error and keeps the current report', async () => {
    const { page, server, errors, close } = await openPage({ savedReport: '# Saved report' });
    try {
      await loadProject(page);
      server.failGenerate = true;
      await button(page, 'Generate Report').click();
      await page.getByText(errorMessages.authentication_failed, { exact: true }).waitFor();
      assert.equal(await page.locator('#report-markdown').inputValue(), '# Saved report');
      assert.equal(server.generated.length, 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
});
