'use client';

import ReportWorkspace from './workspace';
import {
  apiJson,
  apiRequest,
  jsonBody,
  listProjects,
  listProjectStates,
  loadProjectState,
  loadRangeStates,
} from '../app/api-client.ts';
import { checkReportInputSize } from '../lib/report-input';
import { ReportError } from '../app/workspace-errors';
import type { WorkspaceActions } from '../app/workspace-types';

const actions: WorkspaceActions = {
  listProjects,
  loadState: loadProjectState,
  listStates: listProjectStates,
  loadRangeStates,
  generateReport: async input => {
    const sizeError = checkReportInputSize(input);
    if (sizeError) throw new ReportError(sizeError);
    const result = await apiJson('/api/reports/generate', jsonBody(input));
    if (!result || typeof result !== 'object' || !('report' in result) || typeof result.report !== 'string') throw new ReportError('invalid_response');
    return result.report;
  },
  generateSlides: async input => {
    const result = await apiJson('/api/reports/slides', jsonBody(input));
    if (!result || typeof result !== 'object' || !('slides' in result) || typeof result.slides !== 'string') throw new ReportError('invalid_response');
    return result.slides;
  },
  exportSlides: async input => {
    const popup = input.kind === 'web' ? window.open('about:blank', '_blank') : null;
    if (input.kind === 'web' && !popup) throw new ReportError('popup_blocked');
    if (popup) { popup.opener = null; popup.document.body.textContent = 'Preparing presentation…'; }
    try {
      if (input.kind === 'web') {
        const result = await apiJson('/api/reports/web', jsonBody({ slides: input.markdown }));
        if (!result || typeof result !== 'object' || !('url' in result) || typeof result.url !== 'string' || !/^\/api\/reports\/present\/[0-9a-f-]{36}\/$/.test(result.url)) throw new ReportError('invalid_response');
        popup!.location.replace(result.url);
      } else {
        const response = await apiRequest(input.kind === 'pptx' ? '/api/reports/export' : '/api/reports/portable', jsonBody({ slides: input.markdown }));
        const blob = await response.blob();
        const expected = input.kind === 'pptx' ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/zip';
        if (blob.type !== expected) throw new ReportError('invalid_response');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = input.kind === 'pptx' ? 'report.pptx' : 'report-slidev-portable.zip';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) { popup?.close(); throw error; }
  },
};

export default function ConnectedWorkspace() {
  return <ReportWorkspace actions={actions} />;
}
