import { ReportError } from '../app/workspace-errors.ts';
import type { WorkspaceSnapshot, WorkspaceState } from '../app/workspace-types.ts';
import { EVENT_ID } from './state-rules.ts';
import { isRecord, isNonEmptyString } from './json-utils.ts';

export function isValidSnapshot(snapshot: unknown): snapshot is WorkspaceSnapshot & Record<string, unknown> {
  if (!isRecord(snapshot)) return false;

  const validEventId = typeof snapshot.event_id === 'string' && EVENT_ID.test(snapshot.event_id);
  const validCommit = typeof snapshot.source_commit_sha === 'string' && /^[0-9a-f]{40}$/.test(snapshot.source_commit_sha);
  const validTime = typeof snapshot.updated_at === 'string' && Number.isFinite(Date.parse(snapshot.updated_at));
  const pullRequest = snapshot.pull_request;
  const validPullRequest = isRecord(pullRequest) && typeof pullRequest.number === 'number' && Number.isInteger(pullRequest.number) &&
    pullRequest.number > 0 && isNonEmptyString(pullRequest.title);

  return validEventId && validCommit && validTime && validPullRequest;
}

export function checkState(state: unknown, projectId: string): WorkspaceState {
  if (!isValidSnapshot(state) || state.project_id !== projectId) {
    throw new ReportError('invalid_response');
  }

  const hasContent = isNonEmptyString(state.content);
  const hasProjectInfo = isNonEmptyString(state.project_name) &&
    isRecord(state.repository) && isNonEmptyString(state.repository.full_name);

  if (!hasContent || !hasProjectInfo) {
    throw new ReportError('invalid_response');
  }
  return state as WorkspaceState;
}
