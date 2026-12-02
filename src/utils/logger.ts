type Level = 'debug' | 'info' | 'warn' | 'error';

/** Minimal structured JSON logger (one line per event). */
function write(level: Level, scope: string, msg: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, scope, msg, ...meta });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

export function createLogger(scope: string) {
  return {
    debug: (msg: string, meta?: Record<string, unknown>) => write('debug', scope, msg, meta),
    info: (msg: string, meta?: Record<string, unknown>) => write('info', scope, msg, meta),
    warn: (msg: string, meta?: Record<string, unknown>) => write('warn', scope, msg, meta),
    error: (msg: string, meta?: Record<string, unknown>) => write('error', scope, msg, meta),
  };
}
