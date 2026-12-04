import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureLogging, log, setLogLevel } from '../src/main/log';

describe('diagnostic logs', () => {
  let dir: string;
  let current: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'companion-log-test-'));
    current = join(dir, 'companion.log');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    configureLogging(dir, 'warn');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it('applies the current level to both sinks, including after settings changes', () => {
    log.info('hidden info');
    log.warn('visible warning');
    setLogLevel('debug');
    log.debug('visible debug');
    const output = readFileSync(current, 'utf8');
    expect(output).not.toContain('hidden info');
    expect(output).toContain('WARN visible warning');
    expect(output).toContain('DEBUG visible debug');
    expect(console.log).toHaveBeenCalledTimes(1);
  });

  it('omits arbitrary fields, content, tokens, file paths and full URLs in both sinks', () => {
    log.error('renderer failed', {
      code: -1, url: 'https://secret-user:secret-pass@secret-host/secret-path?token=secret',
      password: 'secret', error: 'Failed to read C:\\secret', content: 'nội dung riêng tư',
      'secret-field': 'secret', prompt: 'nội dung riêng tư', reason: 'forged\nlog',
    });
    const output = readFileSync(current, 'utf8');
    expect(output).toContain('"code":-1');
    expect(output).toContain('"protocol":"https:"');
    expect(output).not.toMatch(/secret|riêng tư|forged/);
    expect(console.error).toHaveBeenCalledWith(output.trim());
  });

  it('rotates oversized files, keeping just the latest two archives across restarts', () => {
    for (const marker of ['A', 'B', 'C']) {
      writeFileSync(current, marker.repeat(1024 * 1024));
      configureLogging(dir, 'info');
      log.info('event after restart');
    }
    expect(readdirSync(dir).sort()).toEqual(['companion.log', 'companion.log.1', 'companion.log.2']);
    expect(readFileSync(current + '.1', 'utf8')[0]).toBe('C');
    expect(readFileSync(current + '.2', 'utf8')[0]).toBe('B');
    expect(readFileSync(current, 'utf8')).toContain('event after restart');
  });

  it('continues running if file logging is unavailable', () => {
    writeFileSync(current, 'occupied');
    configureLogging(current, 'info');
    expect(() => log.info('file unavailable')).not.toThrow();
    expect(console.error).toHaveBeenCalledWith('Unable to write companion log file');
    expect(readFileSync(current, 'utf8')).toBe('occupied');
  });
});
