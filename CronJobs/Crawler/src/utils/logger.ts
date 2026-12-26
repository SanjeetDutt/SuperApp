import pino from 'pino';

export type Logger = pino.Logger;

export function createLogger(level: string, appEnv: string): Logger {
  return pino({
    level,
    base: { app: 'web-crawler', env: appEnv },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}
