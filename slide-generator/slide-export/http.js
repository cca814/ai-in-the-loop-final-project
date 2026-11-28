import { reportToSlides, parseReport, ReportFormatError } from './convert.js';
import { planPresentation } from './presentation-plan.js';
import { createClient } from '../report-agent/llm.js';
import { StateInputError } from '../report-agent/state.js';
import { readRequestJson, createOperation, OperationError } from '../report-agent/operation.js';
import { sameOrigin, errorResponse } from '../report-agent/http.js';
import { ModelOutputError } from '../report-agent/errors.js';
import { validateSlideSource, SlideSourceError } from './validate-slides.js';
import { withRenderSlot, RenderBusyError } from './runtime.js';
import { exportPptx } from './export.js';
import { exportPortable } from './portable.js';
import { buildWebSlides } from './web.js';

const headers = { 'Cache-Control': 'no-store' };

function binaryResponse(buffer, contentType, filename) {
  return new Response(new Uint8Array(buffer), { headers: { ...headers, 'Content-Type': contentType, 'Content-Disposition': `attachment; filename="${filename}"` } });
}

export function slideHandler(mode, { render = exportPptx, archive = exportPortable, buildWeb = buildWebSlides, production = process.env.NODE_ENV === 'production' } = {}) {
  if (!['export', 'portable', 'web'].includes(mode)) throw new Error('Unsupported render operation');
  return async request => {
    if (production) return Response.json({ error: 'render_not_configured' }, { status: 403, headers });
    if (!sameOrigin(request)) return Response.json({ error: 'cross_origin_request' }, { status: 403, headers });
    try {
      if (!request.body) throw new SlideSourceError('Missing body.');
      const body = await readRequestJson(request, 300_000);
      if (!body || Object.keys(body).some(key => key !== 'slides')) throw new SlideSourceError('Invalid render request');
      const slides = validateSlideSource(body.slides);
      const operation = createOperation({ signal: request.signal, timeoutMs: 240_000 });
      return await withRenderSlot(async () => {
        if (mode === 'web') return Response.json(await buildWeb(slides, { signal: operation.signal }), { headers });
        const file = await (mode === 'portable' ? archive : render)(slides, { signal: operation.signal });
        if (file.length > 50_000_000 || file[0] !== 0x50 || file[1] !== 0x4b) throw new Error('Invalid export');
        return binaryResponse(file, mode === 'portable' ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          mode === 'portable' ? 'report-slidev-portable.zip' : 'report.pptx');
      }, { signal: operation.signal });
    } catch (error) {
      if (error instanceof SlideSourceError || error instanceof SyntaxError) return Response.json({ error: 'invalid_slides' }, { status: 400, headers });
      if (error instanceof RenderBusyError) return Response.json({ error: 'render_busy' }, { status: 503, headers: { ...headers, 'Retry-After': '5' } });
      if (error instanceof ModelOutputError || error instanceof OperationError) return errorResponse(error);
      return Response.json({ error: 'render_failed' }, { status: 502, headers });
    }
  };
}

export function slidesHandler({ complete } = {}) {
  return async request => {
    if (!sameOrigin(request)) return Response.json({ error: 'cross_origin_request' }, { status: 403 });
    try {
      if (!request.body) throw new StateInputError('Missing body.');
      const body = await readRequestJson(request, 500_000);
      if (!body || Object.keys(body).some(key => !['report', 'automaticEffects'].includes(key)) ||
          typeof body.report !== 'string' || body.report.length > 100_000 ||
          typeof body.automaticEffects !== 'boolean') throw new StateInputError('Invalid slide request.');
      // Check the renderable source before configuring Gemini or requesting effects.
      const baseSlides = reportToSlides(body.report);
      const operation = createOperation({ signal: request.signal, maxCalls: 2 });
      const presentationPlan = body.automaticEffects
        ? await planPresentation(parseReport(body.report), { complete: operation.wrap(complete || createClient({ signal: operation.signal })) })
        : undefined;
      const slides = presentationPlan ? reportToSlides(body.report, { presentationPlan }) : baseSlides;
      return Response.json({ slides }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof ReportFormatError) return Response.json({ error: 'invalid_report' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      return errorResponse(error);
    }
  };
}
