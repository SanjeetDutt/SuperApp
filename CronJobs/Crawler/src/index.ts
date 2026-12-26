import 'dotenv/config';
import { runApplication } from './app';
import { ConfigError, loadConfig } from './config/env';
import type { AppConfig } from './config/env';
import { decideExitCode, ExitCode } from './exitCodes';
import { acquireRunLock } from './lock/runLock';
import { registerShutdownHandlers } from './shutdown';
import { createLogger } from './utils/logger';
import type { Logger } from './utils/logger';

function loadConfigOrNull(): AppConfig | null {
  try {
    return loadConfig();
  } catch (error) {
    const message = error instanceof ConfigError ? error.message : String(error);
    console.error(message);
    return null;
  }
}

async function runLocked(config: AppConfig, logger: Logger, signal: AbortSignal): Promise<number> {
  try {
    const summary = await runApplication(config, logger, signal);
    logger.info({ summary }, 'Crawl run completed');
    if (signal.aborted) return ExitCode.INTERRUPTED;
    return decideExitCode(summary, config.crawl.failOnItemError);
  } catch (error) {
    logger.fatal({ err: error }, 'Crawl run failed');
    return ExitCode.FATAL;
  }
}

async function main(): Promise<number> {
  const config = loadConfigOrNull();
  if (config === null) return ExitCode.FATAL;

  const logger = createLogger(config.logLevel, config.appEnv);
  const signal = registerShutdownHandlers(logger);

  const lock = acquireRunLock(config.lock.path, config.lock.staleMs);
  if (lock === null) {
    logger.warn({ lockPath: config.lock.path }, 'Another crawl run is active; exiting');
    return ExitCode.LOCKED;
  }

  try {
    return await runLocked(config, logger, signal);
  } finally {
    lock.release();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(ExitCode.FATAL);
  },
);
