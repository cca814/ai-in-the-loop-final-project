import { serveWebSlides } from '../../../../../../slide-export/web.js';

export async function GET(_request, context) {
  const { id, asset } = await context.params;
  return serveWebSlides(id, asset || []);
}
