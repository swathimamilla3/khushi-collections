const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'hr',
]);

const VOID_TAGS = new Set(['br', 'hr']);
const DROP_CONTENT_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template']);

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&(amp|lt|gt|quot|#39|#x27);/gi, (m) => ENTITY_MAP[m.toLowerCase()] ?? m);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(raw: string): string | null {
  const decoded = decodeEntities(raw).replace(/[\p{Cc}\s]+/gu, '').trim();
  if (!decoded) return null;
  if (/^\/(?!\/)/.test(decoded)) return decoded;
  try {
    const parsed = new URL(decoded);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {
    return null;
  }
  return null;
}

function extractHref(attrSource: string): string | null {
  const regex = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
  const match = regex.exec(attrSource);
  if (!match) return null;
  const raw = match[1] ?? match[2] ?? match[3] ?? '';
  return safeHref(raw);
}

/**
 * Allowlist HTML sanitiser for CMS rich content. Strips scripts, styles, SVGs,
 * event handlers, comments, and unsafe link protocols (javascript:, data:, vbscript:).
 */
export function sanitiseHtml(input: string): string {
  // Remove HTML comments first.
  const withoutComments = input.replace(/<!--[\s\S]*?-->/g, '');
  let out = '';
  let index = 0;
  let dropUntilTag: string | null = null;

  const tagPattern = /<\s*(\/?)\s*([a-zA-Z0-9:-]+)([^>]*)>/g;
  for (const match of withoutComments.matchAll(tagPattern)) {
    const matchIndex = match.index ?? 0;
    const isClosing = match[1] === '/';
    const tagName = (match[2] ?? '').toLowerCase();
    const attrs = match[3] ?? '';

    if (dropUntilTag) {
      if (isClosing && tagName === dropUntilTag) {
        dropUntilTag = null;
      }
      index = matchIndex + match[0].length;
      continue;
    }

    if (matchIndex > index) {
      out += escapeHtml(withoutComments.slice(index, matchIndex));
    }
    index = matchIndex + match[0].length;

    if (DROP_CONTENT_TAGS.has(tagName)) {
      if (!isClosing && !attrs.trim().endsWith('/')) {
        dropUntilTag = tagName;
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      continue;
    }

    if (isClosing) {
      if (!VOID_TAGS.has(tagName)) {
        out += `</${tagName}>`;
      }
      continue;
    }

    if (tagName === 'a') {
      const href = extractHref(attrs);
      if (href) {
        const external = /^https?:\/\//i.test(href);
        out += `<a href="${escapeHtml(href)}"${external ? ' rel="noopener noreferrer"' : ''}>`;
      } else {
        out += '<a>';
      }
      continue;
    }

    out += `<${tagName}>`;
  }

  if (!dropUntilTag && index < withoutComments.length) {
    out += escapeHtml(withoutComments.slice(index));
  }
  return out.trim();
}
