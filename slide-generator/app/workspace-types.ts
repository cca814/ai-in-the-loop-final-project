// Type-only import: the server validator and Firebase code never enter the browser.
import type { ProjectState } from '../lib/project-state';

export type WorkspaceState = ProjectState;
export type WorkspaceSnapshot = Pick<ProjectState, 'event_id' | 'updated_at' | 'source_commit_sha' | 'pull_request'>;
export type WorkspaceProject = { id: string; name: string; hasReport: boolean; hasSlide: boolean };

export type GenerateReportInput = {
  states: WorkspaceState[];
  brief: string;
};

export type ExportKind = 'web' | 'pptx' | 'portable';

// Supplied by the client-side API adapter.
// Reject with ReportError for known failures; other errors stay generic.
export type WorkspaceActions = {
  listProjects: () => Promise<WorkspaceProject[]>;
  loadState: (projectId: string) => Promise<WorkspaceState>;
  listStates: (projectId: string) => Promise<WorkspaceSnapshot[]>;
  loadRangeStates: (
    projectId: string,
    snapshots: WorkspaceSnapshot[],
  ) => Promise<WorkspaceState[]>;
};
