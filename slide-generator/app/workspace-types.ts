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

// Supplied by the client-side API adapter.
// Reject with ReportError for known failures; other errors stay generic.
export type WorkspaceActions = {
  listProjects: () => Promise<WorkspaceProject[]>;
  loadState: (projectId: string) => Promise<WorkspaceState>;
  listStates: (projectId: string) => Promise<WorkspaceSnapshot[]>;
  loadRangeStates: (projectId: string, snapshots: WorkspaceSnapshot[]) => Promise<WorkspaceState[]>;
  generateReport: (input: GenerateReportInput) => Promise<string>;
  generateSlides: (input: { report: string; automaticEffects: boolean }) => Promise<string>;
  exportSlides: (input: { markdown: string; kind: ExportKind }) => Promise<void>;
};
