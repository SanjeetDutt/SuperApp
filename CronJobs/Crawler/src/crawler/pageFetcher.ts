import type { Browser, BrowserContext, Page } from 'playwright';
import { createContext } from './browser';

export interface PageFetchOptions {
  pageTimeoutMs: number;
  contentSelector: string | undefined;
  userAgent: string | undefined;
}

const NETWORK_IDLE_CAP_MS = 15_000;

async function navigate(page: Page, url: string, timeoutMs: number): Promise<void> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
  if (response && !response.ok()) {
    throw new Error(`Page responded with HTTP ${response.status()}`);
  }
}

async function waitForNetworkIdle(page: Page, timeoutMs: number): Promise<void> {
  try {
    await page.waitForLoadState('networkidle', { timeout: Math.min(timeoutMs, NETWORK_IDLE_CAP_MS) });
  } catch {
    // Busy sites (ads, analytics, polling) may never go idle; use what has rendered so far.
  }
}

async function extractSelectorContent(page: Page, selector: string): Promise<string> {
  const handle = await page.$(selector);
  if (handle === null) throw new Error(`Content selector "${selector}" matched no element`);
  return handle.innerHTML();
}

async function extractContent(page: Page, selector: string | undefined): Promise<string> {
  return selector ? extractSelectorContent(page, selector) : page.content();
}

async function closeContextQuietly(context: BrowserContext): Promise<void> {
  try {
    await context.close();
  } catch {
    // The context may already be closed if the browser crashed.
  }
}

export async function fetchRenderedContent(
  browser: Browser,
  url: string,
  options: PageFetchOptions,
): Promise<string> {
  const context = await createContext(browser, options.userAgent);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(options.pageTimeoutMs);
    await navigate(page, url, options.pageTimeoutMs);
    await waitForNetworkIdle(page, options.pageTimeoutMs);
    return await extractContent(page, options.contentSelector);
  } finally {
    await closeContextQuietly(context);
  }
}
