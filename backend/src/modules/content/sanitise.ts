import sanitizeHtml from 'sanitize-html';

const STORE_ORIGIN = 'https://store.internal';

const ALLOWED_TAGS = [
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
];

function safeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\p{Cc}\s]+/gu, '').trim();
  if (!cleaned) return null;
  let resolved: URL;
  try {
    resolved = new URL(cleaned, STORE_ORIGIN);
  } catch {
    return null;
  }
  if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
  if (!/^https?:\/\//i.test(cleaned)) {
    // Any relative URL that resolves off-origin (such as //evil.example or /\evil.example) is rejected.
    if (resolved.origin !== STORE_ORIGIN) return null;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  }
  return resolved.href;
}

/**
 * Idempotent allowlist HTML sanitiser backed by sanitize-html (htmlparser2).
 * Strips scripts, styles, SVGs, event handlers, and unsafe or off-origin links.
 */
export function sanitiseHtml(input: string): string {
  return sanitizeHtml(input, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'rel'],
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (_tagName, attribs): sanitizeHtml.Tag => {
        const href = safeHref(attribs.href);
        if (!href) return { tagName: 'a', attribs: {} };
        const resultAttribs: sanitizeHtml.Attributes = { href };
        if (/^https?:\/\//i.test(href)) resultAttribs.rel = 'noopener noreferrer';
        return { tagName: 'a', attribs: resultAttribs };
      },
    },
  }).trim();
}
