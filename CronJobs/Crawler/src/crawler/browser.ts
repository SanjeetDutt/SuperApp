import { chromium } from 'playwright';
import type { Browser, BrowserContext } from 'playwright';

export interface BrowserLaunchOptions {
  noSandbox: boolean;
}

export function buildLaunchArgs(noSandbox: boolean): string[] {
  const args = ['--disable-dev-shm-usage'];
  if (noSandbox) args.push('--no-sandbox');
  return args;
}

export function launchBrowser(options: BrowserLaunchOptions): Promise<Browser> {
  return chromium.launch({ headless: true, args: buildLaunchArgs(options.noSandbox) });
}

export function createContext(browser: Browser, userAgent: string | undefined): Promise<BrowserContext> {
  return browser.newContext(userAgent ? { userAgent } : {});
}

export async function closeBrowserQuietly(browser: Browser): Promise<void> {
  try {
    await browser.close();
  } catch {
    // Nothing useful can be done if the browser is already gone.
  }
}
