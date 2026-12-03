import type { Config } from '../../config/config.js';
import type { PageInfo } from './pages.js';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

const UNSAFE: Record<string, string> = { '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' };
/** JSON that cannot end the script element it stands in. */
export const safeJson = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => UNSAFE[c] ?? c);

const TITLE = /<title>[^<]*<\/title>/;
const ICON = /<link rel="icon"[^>]*>/;

/** Everything that comes from the database is escaped here and nowhere else. */
export function renderPage(template: string, config: Config, page: PageInfo): string {
  const { name } = config.store;
  const title = page.title ? `${page.title} | ${name}` : name;
  const absolute = (path: string) => new URL(path, config.publicUrl).href;
  const meta = (key: 'name' | 'property', id: string, content: string) => `<meta data-page ${key}="${id}" content="${escapeHtml(content)}">`;
  const image = page.image ? absolute(page.image) : null;
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', page.description),
    ...(page.canonical ? [`<link data-page rel="canonical" href="${escapeHtml(absolute(page.canonical))}">`] : [meta('name', 'robots', 'noindex')]),
    meta('property', 'og:site_name', name),
    meta('property', 'og:title', page.title ?? name),
    meta('property', 'og:description', page.description),
    meta('property', 'og:type', page.type),
    ...(page.canonical ? [meta('property', 'og:url', absolute(page.canonical))] : []),
    ...(image ? [meta('property', 'og:image', image)] : []),
    meta('name', 'twitter:card', image ? 'summary_large_image' : 'summary'),
    ...page.jsonLd.map((data) => `<script data-page type="application/ld+json">${safeJson(data)}</script>`),
  ].join('\n    ');
  const boot = `<script id="boot" type="application/json">${safeJson(page.boot)}</script>`;
  // Functions, because "$" means something in a replacement text.
  let html = template.replace(TITLE, () => head).replace('</body>', () => `${boot}\n  </body>`);
  if (page.favicon) {
    const icon = `<link rel="icon" href="${escapeHtml(page.favicon)}">`;
    html = html.replace(ICON, () => icon);
  }
  return html;
}
