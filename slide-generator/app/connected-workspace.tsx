'use client';

import ReportWorkspace from './workspace';
import {
  ApiError,
  apiJson,
  apiRequest,
  checkReportInputSize,
  jsonBody,
  listProjects,
  listProjectStates,
  loadProjectState,
  loadStateRange,
} from './api-client.ts';
import { WorkspaceActionError } from './workspace-types';
import type { WorkspaceActions } from './workspace-types';

const apiErrorCodes = ['rate_limited', 'not_found', 'invalid_response', 'history_truncated',
  'not_configured', 'invalid_model_output', 'invalid_report', 'invalid_request',
  'request_too_large', 'invalid_slides', 'render_not_configured',
  'render_busy', 'render_failed'] as const;

async function checked<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof ApiError) {
      throw new WorkspaceActionError(apiErrorCodes.find(code => code === error.code) ?? 'unavailable');
    }
    throw error;
  }
}

const actions: WorkspaceActions = {
  listProjects: () => checked(() => listProjects()),
  loadState: projectId => checked(() => loadProjectState(projectId)),
  listStates: projectId => checked(() => listProjectStates(projectId)),
  loadRange: (projectId, snapshots) => checked(() => loadStateRange(projectId, snapshots)),
  generateReport: input => checked(async () => {
    checkReportInputSize(input);
    const result = await apiJson('/api/reports/generate', jsonBody(input));
    if (!result || typeof result !== 'object' || !('report' in result) || typeof result.report !== 'string') throw new ApiError('invalid_response');
    return result.report;
  }),
  generateSlides: input => checked(async () => {
    const result = await apiJson('/api/reports/slides', jsonBody(input));
    if (!result || typeof result !== 'object' || !('slides' in result) || typeof result.slides !== 'string') throw new ApiError('invalid_response');
    return result.slides;
  }),
  exportSlides: input => checked(async () => {
    const popup = input.kind === 'web' ? window.open('about:blank', '_blank') : null;
    if (input.kind === 'web' && !popup) throw new WorkspaceActionError('popup_blocked');
    if (popup) { popup.opener = null; popup.document.body.textContent = 'Preparing presentation…'; }
    try {
      if (input.kind === 'web') {
        const result = await apiJson('/api/reports/web', jsonBody({ slides: input.markdown }));
        if (!result || typeof result !== 'object' || !('url' in result) || typeof result.url !== 'string' || !/^\/api\/reports\/present\/[0-9a-f-]{36}\/$/.test(result.url)) throw new ApiError('invalid_response');
        popup!.location.replace(result.url);
      } else {
        const response = await apiRequest(input.kind === 'pptx' ? '/api/reports/export' : '/api/reports/portable', jsonBody({ slides: input.markdown }));
        const blob = await response.blob();
        const expected = input.kind === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/zip';
        if (blob.type !== expected) throw new ApiError('invalid_response');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = input.kind === 'pptx' ? 'report.pptx' : 'report-slidev-portable.zip';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) { popup?.close(); throw error; }
  }),
};

export default function ConnectedWorkspace() {
  return <ReportWorkspace actions={actions} />;
}
