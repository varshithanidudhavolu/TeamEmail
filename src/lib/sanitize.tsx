import DOMPurify from 'dompurify';
import parse, { DOMNode, Element, domToReact } from 'html-react-parser';
import type { ReactNode } from 'react';

const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('#')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    return ALLOWED_URL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Defense-in-depth HTML sanitization on top of backend nh3 cleaning.
 * Renders sanitized HTML directly as React elements without dangerouslySetInnerHTML.
 */
export function renderSanitizedEmailHtml(rawHtml: string): ReactNode {
  const cleanHtml = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: [
      'a',
      'abbr',
      'b',
      'blockquote',
      'br',
      'code',
      'dd',
      'del',
      'div',
      'dl',
      'dt',
      'em',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'hr',
      'i',
      'img',
      'li',
      'ol',
      'p',
      'pre',
      'q',
      's',
      'small',
      'span',
      'strong',
      'sub',
      'sup',
      'table',
      'tbody',
      'td',
      'th',
      'thead',
      'tr',
      'u',
      'ul',
    ],
    ALLOWED_ATTR: [
      'href',
      'title',
      'target',
      'rel',
      'src',
      'alt',
      'width',
      'height',
      'colspan',
      'rowspan',
      'align',
      'cite',
    ],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'svg'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover'],
  });

  return parse(cleanHtml, {
    replace(domNode: DOMNode) {
      if (!(domNode instanceof Element)) {
        return;
      }
      if (domNode.name === 'a') {
        const href = domNode.attribs?.href;
        if (!isSafeUrl(href)) {
          return <span>{domToReact(domNode.children as DOMNode[])}</span>;
        }
        return (
          <a
            href={href}
            title={domNode.attribs?.title}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            {domToReact(domNode.children as DOMNode[])}
          </a>
        );
      }
      if (domNode.name === 'img') {
        const src = domNode.attribs?.src;
        if (!isSafeUrl(src)) {
          return null;
        }
        return (
          <img
            src={src}
            alt={domNode.attribs?.alt || 'Email image'}
            title={domNode.attribs?.title}
            referrerPolicy="no-referrer"
            loading="lazy"
          />
        );
      }
      return undefined;
    },
  });
}
