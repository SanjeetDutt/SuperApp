import type { ChangeDetectionMode, NormalizedPage } from '../types';
import { hashContent } from './hasher';
import { normalizeHtml, normalizeToText } from './normalizer';

export interface PageNormalizeOptions {
  mode: ChangeDetectionMode;
  ignoreDatesAndTimes: boolean;
  ignoreSelectors: readonly string[];
}

const DEFAULT_OPTIONS: PageNormalizeOptions = {
  mode: 'smart',
  ignoreDatesAndTimes: true,
  ignoreSelectors: [],
};

export function normalizeContent(
  html: string,
  options: PageNormalizeOptions = DEFAULT_OPTIONS,
): { content: string; format: 'html' | 'text' } {
  if (options.mode === 'strict') {
    return { content: normalizeHtml(html), format: 'html' };
  }
  return {
    content: normalizeToText(html, {
      ignoreDatesAndTimes: options.ignoreDatesAndTimes,
      ignoreSelectors: options.ignoreSelectors,
    }),
    format: 'text',
  };
}

export function toNormalizedPage(
  html: string,
  options: PageNormalizeOptions = DEFAULT_OPTIONS,
): NormalizedPage {
  const { content, format } = normalizeContent(html, options);
  return { content, hash: hashContent(content), format };
}
