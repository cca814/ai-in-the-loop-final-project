// Type-only import: the server validator and Firebase code never enter the browser.
import type { ProjectState } from '../lib/project-state';

export type WorkspaceState = ProjectState;
export type WorkspaceSnapshot = Pick<ProjectState, 'event_id' | 'updated_at' | 'source_commit_sha' | 'pull_request'>;
export type WorkspaceProject = { id: string; name: string };

export type GenerateReportInput = {
  states: WorkspaceState[];
  brief: string;
};

export type ExportKind = 'web' | 'pptx' | 'portable';

export type WorkspaceErrorCode =
  | 'project_mismatch'
  | 'history_truncated'
  | 'empty_report'
  | 'empty_slides'
  | 'not_found'
  | 'invalid_response'
  | 'not_configured'
  | 'invalid_model_output'
  | 'invalid_report'
  | 'invalid_request'
  | 'request_too_large'
  | 'invalid_slides'
  | 'render_not_configured'
  | 'render_busy'
  | 'render_failed'
  | 'popup_blocked'
  | 'unavailable'
  | 'rate_limited';

// Adapters expose a known code, never a provider response or arbitrary message.
export class WorkspaceActionError extends Error {
  constructor(readonly code: WorkspaceErrorCode) {
    super(code);
    this.name = 'WorkspaceActionError';
  }
}

// Supplied by the client-side API adapter.
// Reject with WorkspaceActionError for known failures; other errors stay generic.
export type WorkspaceActions = {
  listProjects: () => Promise<WorkspaceProject[]>;
  loadState: (projectId: string) => Promise<WorkspaceState>;
  listStates: (projectId: string) => Promise<WorkspaceSnapshot[]>;
  loadRange: (projectId: string, snapshots: WorkspaceSnapshot[]) => Promise<WorkspaceState[]>;
  generateReport: (input: GenerateReportInput) => Promise<string>;
  generateSlides: (input: { report: string; automaticEffects: boolean }) => Promise<string>;
  exportSlides: (input: { markdown: string; kind: ExportKind }) => Promise<void>;
};
