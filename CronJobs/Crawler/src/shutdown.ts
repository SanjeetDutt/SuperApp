import type { Logger } from './utils/logger';

export function registerShutdownHandlers(logger: Logger): AbortSignal {
  const controller = new AbortController();

  const handler = (signal: NodeJS.Signals): void => {
    if (controller.signal.aborted) {
      logger.warn({ signal }, 'Second signal received; forcing exit');
      process.exit(1);
    }
    logger.warn({ signal }, 'Shutdown requested; finishing in-flight pages');
    controller.abort();
  };

  process.on('SIGINT', handler);
  process.on('SIGTERM', handler);
  return controller.signal;
}
