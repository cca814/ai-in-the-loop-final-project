import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type {
  WorkspaceActions,
  WorkspaceProject,
  WorkspaceSnapshot,
  WorkspaceState,
} from '@/app/workspace-types';
import { ReportError, errorMessages } from '../app/workspace-errors';
import StateTimeline from './state-timeline';
import StateDetails from './state-details';
import { defaultBrief } from '@/lib/reports/prompt';
import { HISTORY_LIMIT } from '@/lib/state-rules';

interface ProjectDetailsProp {
  actions: WorkspaceActions;
  onProjectChanged: (changed: boolean) => void;
  reportStart: string | null;
  onRangeChanged: (changed: boolean) => void;
  hasReport: boolean;
  hasDraft: boolean;
  handleGenerateReport: (projectId: string, snapshots: WorkspaceSnapshot[], brief: string) => void;
  onLoaded: () => void;
  pending: string;
  busyRef: RefObject<boolean>;
  setPending: (pending: string) => void;
  setErrorMessage: (message: string) => void;
  setNotice: (notice: string) => void;
}

export default function ProjectDetails({
  actions, onProjectChanged, reportStart, onRangeChanged, hasReport, hasDraft,
  handleGenerateReport, onLoaded, pending, busyRef,
  setPending, setErrorMessage, setNotice,
}: ProjectDetailsProp) {
  const { listProjects, loadState, listStates } = actions;
  const [projectId, setProjectId] = useState('');
  const [selected, setSelected] = useState<WorkspaceState | null>(null);
  const [brief, setBrief] = useState(defaultBrief);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [snapshots, setSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [rangeStart, setRangeStart] = useState(0);
  const [historyLimited, setHistoryLimited] = useState(false);
  const projectChanged = !!selected && selected.project_id !== projectId;
  const canGenerateReport = !!selected && !projectChanged;
  const rangeChanged = hasReport && reportStart !== null
    && reportStart !== (snapshots[rangeStart]?.event_id ?? null);

  useEffect(() => {
    onProjectChanged(projectChanged);
  }, [projectChanged, onProjectChanged]);

  function handleRangeChange(start: number) {
    setRangeStart(start);
    onRangeChanged(hasReport && reportStart !== null
      && reportStart !== (snapshots[start]?.event_id ?? null));
  }

  const handleListProjects = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPending('Refresh projects');
    setErrorMessage('');
    setNotice('');
    try {
      const result = await listProjects();
      setProjects(result);
      setProjectId(previous => result.some(project => project.id === previous) ? previous : '');
      setProjectsLoaded(true);
    } catch (error) {
      setErrorMessage(error instanceof ReportError
        ? errorMessages[error.code]
        : 'The operation could not be completed. Your current content has been kept.');
    } finally {
      busyRef.current = false;
      setPending('');
    }
  }, [listProjects, busyRef, setPending, setErrorMessage, setNotice]);

  useEffect(() => {
    // Start the initial request with the same loading state as a manual refresh.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void handleListProjects();
  }, [handleListProjects]);

  const handleLoad = useCallback(async () => {
    if (busyRef.current || !projects.some(project => project.id === projectId)) return;
    if (hasDraft && !window.confirm('Loading a project will clear the current report and slides. Continue?')) return;
    const id = projectId.trim();
    busyRef.current = true;
    setPending('Load project');
    setErrorMessage('');
    setNotice('');
    try {
      const [result, history] = await Promise.all([
        loadState(id),
        listStates(id).catch(error => {
          // An incomplete history must not disable the existing latest-State workflow.
          if (error instanceof ReportError && error.code === 'history_truncated') {
            return null;
          }
          throw error;
        }),
      ]);
      if (result.project_id !== id) throw new ReportError('project_mismatch');

      // Both requests must describe the same latest version before replacing a draft.
      if (history && history.at(-1)?.event_id !== result.event_id) {
        throw new ReportError('invalid_response');
      }

      setSelected(result);
      setSnapshots(history ?? [result]);
      setRangeStart(history ? history.length - 1 : 0);
      setHistoryLimited(history === null);
      onLoaded();
      setNotice('Project loaded.');
    } catch (error) {
      setErrorMessage(error instanceof ReportError
        ? errorMessages[error.code]
        : 'The operation could not be completed. Your current content has been kept.');
    } finally {
      busyRef.current = false;
      setPending('');
    }
  }, [loadState, listStates, busyRef, projects, projectId, hasDraft, onLoaded, setPending, setErrorMessage, setNotice]);

  return (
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
          onChange={handleRangeChange}
        />
        <StateDetails
          latest={selected}
          snapshots={snapshots.slice(rangeStart)}
          loadRangeStates={actions.loadRangeStates}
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
      <button className="reports-primary" disabled={!!pending || !canGenerateReport} onClick={() => {
        if (selected && canGenerateReport && !busyRef.current) {
          handleGenerateReport(selected.project_id, snapshots.slice(rangeStart), brief);
        }
      }}>
        {hasReport ? 'Regenerate report' : 'Generate report'}
      </button>
    </section>
  );
}
