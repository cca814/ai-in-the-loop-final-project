'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ReportEditor from './ReportEditor';
import ProjectDetails from './ProjectDetails';
import Presentation from './Presentation';
import { ReportError, errorMessages } from '../app/workspace-errors';
import type {
  WorkspaceActions,
  WorkspaceSnapshot,
} from '../app/workspace-types';
import './workspace.css';

export default function ReportWorkspace({ actions }: { actions: WorkspaceActions }) {
  const [projectChanged, setProjectChanged] = useState(false);
  const [rangeChanged, setRangeChanged] = useState(false);
  const [reportStart, setReportStart] = useState<string | null>(null);
  const [report, setReport] = useState('');
  const [hasSlides, setHasSlides] = useState(false);
  const [presentationResetVersion, setPresentationResetVersion] = useState(0);
  const [pending, setPending] = useState('');
  const busy = useRef(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!report && !hasSlides) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [report, hasSlides]);

  const run = useCallback(async (label: string, operation: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(label);
    setErrorMessage('');
    setNotice('');
    try {
      await operation();
    } catch (error) {
      setErrorMessage(error instanceof ReportError
        ? errorMessages[error.code]
        : 'The operation could not be completed. Your current content has been kept.');
    } finally {
      busy.current = false;
      setPending('');
    }
  }, []);

  const handleProjectLoaded = useCallback(() => {
    setProjectChanged(false);
    setRangeChanged(false);
    setReportStart(null);
    setReport('');
    setHasSlides(false);
    setPresentationResetVersion(version => version + 1);
  }, []);

  function handleGenerateReport(projectId: string, selectedSnapshots: WorkspaceSnapshot[], brief: string) {
    if (projectChanged || busy.current) return;
    if (report && !window.confirm('Regenerating will replace the current report. Continue?')) return;
    void run('Generate report', async () => {
      const states = await actions.loadRangeStates(projectId, selectedSnapshots);
      const result = await actions.generateReport({ states, brief });
      if (!result.trim()) throw new ReportError('empty_report');
      setReport(result);
      setReportStart(selectedSnapshots[0]?.event_id ?? null);
      setRangeChanged(false);
      setHasSlides(false);
      setPresentationResetVersion(version => version + 1);
      setNotice('Report generated. Please review its content.');
    });
  }

  function editReport(value: string) {
    if (value === report) return;
    setReport(value);
    if (!value.trim()) {
      setReportStart(null);
      setRangeChanged(false);
    }
  }

  return (
    <main className="reports-workspace">
      <header className="reports-header"><h1>Project report</h1></header>
      {(report || hasSlides) && <p className="reports-caption">Download Markdown before leaving. Changes are not saved.</p>}
      <div className="reports-grid">
        <ProjectDetails
          actions={actions}
          onProjectChanged={setProjectChanged}
          reportStart={reportStart}
          onRangeChanged={setRangeChanged}
          hasReport={!!report}
          hasDraft={!!report || hasSlides}
          handleGenerateReport={handleGenerateReport}
          onLoaded={handleProjectLoaded}
          pending={pending}
          busyRef={busy}
          setPending={setPending}
          setErrorMessage={setErrorMessage}
          setNotice={setNotice}
        />
        <ReportEditor value={report} onChange={editReport} disabled={!!pending} />
      </div>
      <Presentation
        actions={actions}
        report={report}
        sourceChanged={projectChanged || rangeChanged}
        resetVersion={presentationResetVersion}
        onSlidesChange={setHasSlides}
        pending={pending}
        busyRef={busy}
        run={run}
        setNotice={setNotice}
      />
      {(pending || notice) && <p className="reports-status" role="status">{pending ? pending + '...' : notice}</p>}
      {errorMessage && <p className="reports-error" role="alert">{errorMessage}</p>}
    </main>
  );
}
