import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const priority = { debug: 0, info: 1, warn: 2, error: 3 } as const;
type Level = keyof typeof priority;
type Fields = Record<string, string | number | boolean | null | undefined>;
const MAX_FILE_BYTES = 1024 * 1024;

let minimumLevel: Level = 'info';
let logDirectory: string | undefined;
let reportedFileFailure = false;

export function setLogLevel(level: Level): void {
  minimumLevel = level;
}

export function configureLogging(directory: string, level: Level): void {
  logDirectory = directory;
  reportedFileFailure = false;
  setLogLevel(level);
}

// Log messages are developer-authored event names. Only allow diagnostic metadata
// through to the sinks. Exception messages, paths and request bodies can contain
// chat text or credentials, even when domain-specific secret patterns don't match.
function diagnosticFields(fields: Fields): Fields {
  const result: Fields = {};
  for (const key of ['version', 'dev', 'x', 'y', 'channel', 'code', 'reason', 'exitCode', 'permission', 'accelerator']) {
    const value = fields[key];
    if (typeof value === 'number' || typeof value === 'boolean' ||
        (typeof value === 'string' && /^[a-zA-Z0-9.:_+-]{1,96}$/.test(value))) {
      result[key] = value;
    }
  }
  if (typeof fields.url === 'string') {
    try {
      // Hostnames, paths and query parameters may all contain personal information.
      const { protocol } = new URL(fields.url);
      result.protocol = ['https:', 'http:', 'file:'].includes(protocol) ? protocol : 'other';
    } catch {
      result.protocol = 'invalid';
    }
  }
  return result;
}

function appendToLog(directory: string, line: string): void {
  const current = join(directory, 'companion.log');
  const previous = current + '.1';
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const size = statSync(current, { throwIfNoEntry: false })?.size ?? 0;
  if (size > 0 && size + Buffer.byteLength(line) > MAX_FILE_BYTES) {
    if (existsSync(previous)) {
      rmSync(current + '.2', { force: true });
      renameSync(previous, current + '.2');
    }
    renameSync(current, previous);
  }
  appendFileSync(current, line, { mode: 0o600 });
}

function write(level: Level, message: string, fields?: Fields): void {
  if (priority[level] < priority[minimumLevel]) return;
  const event = message.slice(0, 256).replace(/[\r\n]/g, ' ');
  const metadata = fields ? diagnosticFields(fields) : {};
  const suffix = Object.keys(metadata).length ? ' ' + JSON.stringify(metadata) : '';
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${event}${suffix}`;
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);

  if (!logDirectory) return;
  try {
    appendToLog(logDirectory, line + '\n');
    reportedFileFailure = false;
  } catch {
    if (!reportedFileFailure) console.error('Unable to write companion log file');
    reportedFileFailure = true;
  }
}

export const log = {
  debug: (message: string, fields?: Fields) => write('debug', message, fields),
  info: (message: string, fields?: Fields) => write('info', message, fields),
  warn: (message: string, fields?: Fields) => write('warn', message, fields),
  error: (message: string, fields?: Fields) => write('error', message, fields),
};
