'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import MarkdownEditor from './markdown-editor';
import StateDetails from './state-details';
import StateTimeline from './state-timeline';
import { HISTORY_LIMIT } from './api-client.mjs';
import { WorkspaceActionError } from './workspace-types';
import type {
  ExportKind,
  WorkspaceActions,
  WorkspaceErrorCode,
  WorkspaceProject,
  WorkspaceSnapshot,
  WorkspaceState,
} from './workspace-types';
import './workspace.css';

const defaultBrief = 'Introduce the project and its overall architecture, then summarize recent progress and outstanding issues.';
const errorMessages: Record<WorkspaceErrorCode, string> = {
  project_mismatch: 'The returned State does not match the selected project.',
  history_truncated: 'This project has more than 200 States. The current history API cannot load the complete timeline.',
  empty_report: 'No report was returned. Your current draft has been kept.',
  empty_slides: 'No slide source was returned. Your current source has been kept.',
  not_found: 'No current State is available for this project.',
  invalid_response: 'The server returned incomplete or inconsistent data. Your current content has been kept.',
  not_configured: 'The server Gemini configuration is missing or invalid. Check GEMINI_API_KEY and GEMINI_MODEL on the server.',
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
};
type Slides = { markdown: string; report: string; automaticEffects: boolean };

function download(markdown: string, filename: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReportWorkspace({ actions }: { actions: WorkspaceActions }) {
  const [projectId, setProjectId] = useState('');
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [selected, setSelected] = useState<WorkspaceState | null>(null);
  const [snapshots, setSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [rangeStart, setRangeStart] = useState(0);
  const [historyLimited, setHistoryLimited] = useState(false);
  const [reportStart, setReportStart] = useState<string | null>(null);
  const [brief, setBrief] = useState(defaultBrief);
  const [report, setReport] = useState('');
  const [slides, setSlides] = useState<Slides | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [automaticEffects, setAutomaticEffects] = useState(true);
  const [kind, setKind] = useState<ExportKind>('web');
  const [pending, setPending] = useState('');
  const busy = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const slidesCurrent = !!slides && slides.report === report && slides.automaticEffects === automaticEffects;
  const projectChanged = !!selected && selected.project_id !== projectId;
  const rangeStartId = snapshots[rangeStart]?.event_id ?? null;
  const hasGeneratedReport = !!report && reportStart !== null;
  const rangeChanged = hasGeneratedReport && reportStart !== rangeStartId;
  const canGenerateReport = !!selected && !projectChanged;
  const canGenerateSlides = !!report.trim() && !projectChanged && !rangeChanged;
  const canExport = slidesCurrent && confirmed === report && !projectChanged && !rangeChanged;

  useEffect(() => {
    if (!report && !slides) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [report, slides]);

  const run = useCallback(async (label: string, operation: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(label);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (cause) {
      setError(cause instanceof WorkspaceActionError
        ? errorMessages[cause.code]
        : 'The operation could not be completed. Your current content has been kept.');
    } finally {
      busy.current = false;
      setPending('');
    }
  }, []);

  const handleListProjects = useCallback(() => {
    const list = actions.listProjects;
    if (busy.current) return;
    void run('Refresh projects', async () => {
      const result = await list();
      setProjects(result);
      setProjectId(previous => result.some(project => project.id === previous) ? previous : '');
      setProjectsLoaded(true);
    });
  }, [actions.listProjects, run]);

  useEffect(() => {
    handleListProjects();
  }, [handleListProjects]);

  function handleLoad() {
    if (busy.current || !projects.some(project => project.id === projectId)) return;
    if ((report || slides) && !window.confirm('Loading a project will clear the current report and slides. Continue?')) return;
    const id = projectId.trim();
    void run('Load project', async () => {
      const [result, history] = await Promise.all([
        actions.loadState(id),
        actions.listStates(id).catch(cause => {
          // An incomplete history must not disable the existing latest-State workflow.
          if (cause instanceof WorkspaceActionError && cause.code === 'history_truncated') {
            return null;
          }
          throw cause;
        }),
      ]);
      if (result.project_id !== id) throw new WorkspaceActionError('project_mismatch');

      // Both requests must describe the same latest version before replacing a draft.
      if (history && history.at(-1)?.event_id !== result.event_id) {
        throw new WorkspaceActionError('invalid_response');
      }

      setSelected(result);
      setSnapshots(history ?? [result]);
      setRangeStart(history ? history.length - 1 : 0);
      setHistoryLimited(history === null);
      setReportStart(null);
      setReport('');
      setSlides(null);
      setConfirmed(null);
      setNotice('Project loaded.');
    });
  }

  function handleGenerateReport() {
    if (!selected || !canGenerateReport || busy.current) return;
    if (report && !window.confirm('Regenerating will replace the current report. Continue?')) return;
    void run('Generate report', async () => {
      const selectedSnapshots = snapshots.slice(rangeStart);
      const states = await actions.loadRange(selected.project_id, selectedSnapshots);
      const result = await actions.generateReport({ states, brief });
      if (!result.trim()) throw new WorkspaceActionError('empty_report');
      setReport(result);
      setReportStart(rangeStartId);
      setSlides(null);
      setConfirmed(null);
      setNotice('Report generated. Please review its content.');
    });
  }

  function editReport(value: string) {
    if (value === report) return;
    setReport(value);
    if (!value.trim()) {
      setReportStart(null);
    }
    setConfirmed(null);
  }

  function handleGenerateSlides() {
    if (!canGenerateSlides || confirmed !== report || busy.current) return;
    if (slides && !window.confirm('Regenerating will replace the current slides.md. Continue?')) return;
    void run('Generate Slidev source', async () => {
      const result = await actions.generateSlides({ report, automaticEffects });
      if (!result.trim()) throw new WorkspaceActionError('empty_slides');
      setSlides({ markdown: result, report, automaticEffects });
      setNotice('Slidev source generated.');
    });
  }

  function handleExport() {
    if (!canExport || !slides || busy.current) return;
    void run('Export presentation', async () => {
      await actions.exportSlides({ markdown: slides.markdown, kind });
      setNotice('Presentation operation completed.');
    });
  }

  return (
    <main className="reports-workspace">
      <header className="reports-header"><h1>Project report</h1></header>
      {(report || slides) && <p className="reports-caption">Download Markdown before leaving. Changes are not saved.</p>}
      <div className="reports-grid">
        <section className="reports-card" aria-labelledby="source-title">
          <div className="reports-sectionHeader">
            <h2 id="source-title">Project</h2>
            <button className="reports-secondary" disabled={!!pending} onClick={handleListProjects}>Refresh projects</button>
          </div>
          <select aria-label="Available projects" value={projects.some(project => project.id === projectId) ? projectId : ''}
            disabled={!!pending || !projects.length} onChange={event => setProjectId(event.target.value)}>
            <option value="">{projectsLoaded && !projects.length ? 'No projects available' : 'Select a project'}</option>
            {projects.map(project => <option key={project.id} value={project.id}>
              {projects.some(other => other.id !== project.id && other.name === project.name) ? `${project.name} (${project.id})` : project.name}
            </option>)}
          </select>
          <button className="reports-primary" disabled={!!pending || !projects.some(project => project.id === projectId)}
            onClick={handleLoad}>Load project</button>
          {projectChanged && <p className="reports-stale" role="status">Load the selected project to continue.</p>}
          {selected && <>
            <p className="reports-caption">Loaded: {selected.project_name}</p>
            {historyLimited && (
              <p className="reports-caption" role="status">
                History exceeds {HISTORY_LIMIT} States. Only the latest State is available; the timeline is disabled.
              </p>
            )}
            <StateTimeline
              snapshots={snapshots}
              start={rangeStart}
              disabled={!!pending || projectChanged || historyLimited}
              onChange={setRangeStart}
            />
            <StateDetails
              latest={selected}
              snapshots={snapshots.slice(rangeStart)}
              loadRange={actions.loadRange}
            />
          </>}
          {rangeChanged && (
            <p className="reports-stale" role="status">
              The report period changed. Regenerate the report to use this range. Your draft has been kept.
            </p>
          )}
          <label className="reports-label reports-snapshotLabel" htmlFor="report-brief">Report brief</label>
          <textarea id="report-brief" rows={4} maxLength={4000} value={brief} disabled={!!pending || !canGenerateReport}
            onChange={event => setBrief(event.target.value)} />
          <button className="reports-primary" disabled={!!pending || !canGenerateReport} onClick={handleGenerateReport}>
            {report ? 'Regenerate report' : 'Generate report'}
          </button>
        </section>
        <section className="reports-card reports-editorCard" aria-labelledby="report-title">
          <div className="reports-sectionHeader">
            <h2 id="report-title">Report</h2>
            <button className="reports-secondary" disabled={!report.trim()} onClick={() => download(report, 'report.md')}>Download Markdown</button>
          </div>
          <MarkdownEditor value={report} onChange={editReport} disabled={!!pending} />
        </section>
      </div>
      <section className="reports-card reports-slidesSection" aria-labelledby="slides-title">
        <h2 id="slides-title">Presentation</h2>
        <label className="reports-confirm">
          <input type="checkbox" checked={!!report && confirmed === report} disabled={!!pending || !canGenerateSlides}
            onChange={event => setConfirmed(event.target.checked ? report : null)} />
          I have reviewed the report
        </label>
        <label className="reports-confirm">
          <input type="checkbox" checked={automaticEffects} disabled={!!pending}
            onChange={event => setAutomaticEffects(event.target.checked)} />
          Automatic effects
        </label>
        <button className="reports-primary" disabled={!!pending || !canGenerateSlides || confirmed !== report} onClick={handleGenerateSlides}>Generate slides</button>
        {slides && !slidesCurrent && <p className="reports-stale">The report or effects changed. Regenerate slides before exporting.</p>}
        <div className="reports-exportActions">
          <select aria-label="Presentation format" value={kind} disabled={!!pending}
            onChange={event => setKind(event.target.value as ExportKind)}>
            <option value="web">Slidev web presentation</option>
            <option value="pptx">PowerPoint file</option>
            <option value="portable">Portable folder (ZIP)</option>
          </select>
          <button className="reports-primary" disabled={!!pending || !canExport} onClick={handleExport}>
            {kind === 'web' ? 'Open web presentation' : kind === 'pptx' ? 'Download PPTX' : 'Download portable folder'}
          </button>
        </div>
        {slides && <details className="reports-details">
          <summary>Slidev source</summary>
          <textarea aria-label="Slidev source (read-only)" id="slides-markdown" rows={8} value={slides.markdown} readOnly spellCheck={false} />
          <button className="reports-secondary" onClick={() => download(slides.markdown, 'slides.md')}>Download slides.md</button>
        </details>}
      </section>
      {(pending || notice) && <p className="reports-status" role="status">{pending ? pending + '...' : notice}</p>}
      {error && <p className="reports-error" role="alert">{error}</p>}
    </main>
  );
}
