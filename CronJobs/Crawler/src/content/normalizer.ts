import { HTMLElement, Node, NodeType, parse } from 'node-html-parser';
import { scrubDatesAndTimes } from './dateScrubber';

export interface TextNormalizeOptions {
  ignoreDatesAndTimes: boolean;
  ignoreSelectors: readonly string[];
}

const REMOVABLE_ELEMENTS: readonly string[] = ['script', 'style', 'noscript', 'iframe', 'svg'];

const NON_CONTENT_TAGS: readonly string[] = [
  'script',
  'style',
  'noscript',
  'iframe',
  'svg',
  'template',
];

const VOLATILE_ATTRIBUTES: readonly string[] = [
  'nonce',
  'data-reactid',
  'data-react-checksum',
  'data-reactroot',
];

const BLOCK_TAGS = new Set<string>([
  'address',
  'article',
  'aside',
  'blockquote',
  'br',
  'dd',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tbody',
  'tfoot',
  'thead',
  'tr',
  'ul',
]);

const CELL_TAGS = new Set<string>(['td', 'th']);

function removeElements(html: string, tags: readonly string[]): string {
  return tags.reduce(
    (current, tag) => current.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi'), ''),
    html,
  );
}

export function removeComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

export function removeTokenMetaTags(html: string): string {
  return html.replace(/<meta\b[^>]*(?:csrf|xsrf|nonce)[^>]*>/gi, '');
}

export function removeVolatileAttributes(html: string): string {
  const names = VOLATILE_ATTRIBUTES.join('|');
  const pattern = new RegExp(
    `\\s(?:${names})(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+))?(?=[\\s/>])`,
    'gi',
  );
  return html.replace(pattern, '');
}

export function collapseWhitespace(html: string): string {
  return html.replace(/\s+/g, ' ').replace(/>\s+</g, '><').trim();
}

export function normalizeHtml(html: string): string {
  const withoutNoise = removeTokenMetaTags(removeComments(removeElements(html, REMOVABLE_ELEMENTS)));
  return collapseWhitespace(removeVolatileAttributes(withoutNoise));
}

function removeMatchingElements(root: HTMLElement, selectors: readonly string[]): void {
  for (const selector of selectors) {
    for (const element of root.querySelectorAll(selector)) {
      element.remove();
    }
  }
}

function normalizeTimeElements(root: HTMLElement): void {
  for (const element of root.querySelectorAll('time')) {
    element.set_content('<TIME>');
  }
}

function collectTextChunks(node: Node, chunks: string[]): void {
  if (node.nodeType === NodeType.TEXT_NODE) {
    chunks.push(node.text);
    return;
  }

  if (!(node instanceof HTMLElement)) return;

  const tag = (node.rawTagName ?? '').toLowerCase();
  if (tag === 'br' || tag === 'hr') {
    chunks.push('\n');
    return;
  }

  const isBlock = BLOCK_TAGS.has(tag);
  const isCell = CELL_TAGS.has(tag);

  if (isBlock) chunks.push('\n');
  else if (isCell) chunks.push(' ');

  for (const child of node.childNodes) {
    collectTextChunks(child, chunks);
  }

  if (isBlock) chunks.push('\n');
  else if (isCell) chunks.push(' ');
}

function formatLines(rawText: string, ignoreDatesAndTimes: boolean): string {
  const lines = rawText
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .map((line) => (ignoreDatesAndTimes ? scrubDatesAndTimes(line).replace(/\s+/g, ' ').trim() : line))
    .filter((line) => line.length > 0);
  return lines.join('\n');
}

/**
 * Extracts visible, block-separated text from HTML after removing non-content
 * elements, ignored CSS selectors, and (optionally) temporal expressions.
 */
export function normalizeToText(html: string, options: TextNormalizeOptions): string {
  const parsed = parse(html, { comment: false });
  const target = parsed.querySelector('body') ?? parsed;

  removeMatchingElements(target, NON_CONTENT_TAGS);
  if (options.ignoreSelectors.length > 0) {
    removeMatchingElements(target, options.ignoreSelectors);
  }
  if (options.ignoreDatesAndTimes) {
    normalizeTimeElements(target);
  }

  const chunks: string[] = [];
  collectTextChunks(target, chunks);
  return formatLines(chunks.join(''), options.ignoreDatesAndTimes);
}
