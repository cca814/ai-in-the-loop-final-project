import { useState } from 'react';
import type { RefObject } from 'react';
import type { ExportKind, WorkspaceActions } from '../app/workspace-types';
import { ReportError } from '../app/workspace-errors';

interface PresentationProps {
  actions: WorkspaceActions;
  report: string;
  sourceChanged: boolean;
  resetVersion: number;
  onSlidesChange: (hasSlides: boolean) => void;
  pending: string;
  busyRef: RefObject<boolean>;
  run: (label: string, operation: () => Promise<void>) => Promise<void>;
  setNotice: (notice: string) => void;
}

type Slides = { markdown: string; report: string; automaticEffects: boolean };

function download(markdown: string, filename: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Presentation({
  actions, report, sourceChanged, resetVersion, onSlidesChange,
  pending, busyRef, run, setNotice,
}: PresentationProps) {
  const [slides, setSlides] = useState<Slides | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [automaticEffects, setAutomaticEffects] = useState(true);
  const [kind, setKind] = useState<ExportKind>('web');
  const [previousSource, setPreviousSource] = useState({ report, resetVersion });

  // Editing requires another review; loading or regenerating also clears slides.
  // Adjust before rendering so stale confirmation cannot enable an export.
  if (previousSource.report !== report || previousSource.resetVersion !== resetVersion) {
    setPreviousSource({ report, resetVersion });
    setConfirmed(null);
    if (previousSource.resetVersion !== resetVersion) setSlides(null);
  }

  const slidesCurrent = !!slides && slides.report === report && slides.automaticEffects === automaticEffects;
  const canGenerateSlides = !!report.trim() && !sourceChanged;
  const canExport = slidesCurrent && confirmed === report && !sourceChanged;

  function handleGenerateSlides() {
    if (!canGenerateSlides || confirmed !== report || busyRef.current) return;
    if (slides && !window.confirm('Regenerating will replace the current slides.md. Continue?')) return;
    void run('Generate Slidev source', async () => {
      const result = await actions.generateSlides({ report, automaticEffects });
      if (!result.trim()) throw new ReportError('empty_slides');
      setSlides({ markdown: result, report, automaticEffects });
      onSlidesChange(true);
      setNotice('Slidev source generated.');
    });
  }

  function handleExport() {
    if (!canExport || !slides || busyRef.current) return;
    void run('Export presentation', async () => {
      await actions.exportSlides({ markdown: slides.markdown, kind });
      setNotice('Presentation operation completed.');
    });
  }

  return (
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
  );
}
