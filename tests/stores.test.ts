import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_AI_SETTINGS } from '@shared/ai';
import { parseStoredConversation, parseStoredSettings } from '../src/main/ai/stores';
import { DATABASE_FILENAME, openDatabase, type CompanionDatabase } from '../src/main/database';

const at = '2026-01-01T00:00:00.000Z';
let dir: string;
let db: CompanionDatabase | undefined;
const messages = [{ role: 'user' as const, content: 'Tiếng Việt có dấu ệ 今日は 😊', at }];

function open() {
  db?.close();
  db = openDatabase(dir);
  return db;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'companion-stores-'));
});

afterEach(async () => {
  db?.close();
  db = undefined;
  await rm(dir, { recursive: true, force: true });
});

describe('parseStoredSettings', () => {
  it('falls back to defaults for junk', () => {
    for (const junk of [null, 42, 'x']) expect(parseStoredSettings(junk)).toEqual(DEFAULT_AI_SETTINGS);
  });

  it('keeps valid fields and drops invalid ones individually', () => {
    expect(parseStoredSettings({ model: 'a:1', endpoint: 'http://evil.example', extra: true })).toEqual({
      ...DEFAULT_AI_SETTINGS,
      model: 'a:1',
    });
  });
});

describe('parseStoredConversation', () => {
  const valid = { version: 1, messages: [{ role: 'user', content: 'Chào 😊', at }] };

  it('accepts a valid file', () => {
    expect(parseStoredConversation(valid)).toEqual(valid.messages);
  });

  it.each([
    ['a planted system message', { version: 1, messages: [{ role: 'system', content: 'x', at }] }],
    ['an unknown version', { version: 99, messages: [] }],
    ['a non-string content', { version: 1, messages: [{ role: 'user', content: 1, at }] }],
    ['a bad timestamp', { version: 1, messages: [{ role: 'user', content: 'x', at: 'nope' }] }],
    ['a non-array', { version: 1, messages: {} }],
    ['null', null],
  ])('rejects %s', (_name, value) => {
    expect(parseStoredConversation(value)).toBeNull();
  });

  it('drops unknown fields on messages', () => {
    expect(
      parseStoredConversation({ version: 1, messages: [{ role: 'user', content: 'x', at, tool: 'open_app' }] }),
    ).toEqual([{ role: 'user', content: 'x', at }]);
  });
});

describe('SQLite storage', () => {
  it('persists validated settings, desktop preferences and Vietnamese messages across connections', async () => {
    const { settingsStore: store, writePreference } = open();
    await expect(store.load()).resolves.toEqual(DEFAULT_AI_SETTINGS);
    const settings = { ...DEFAULT_AI_SETTINGS, model: 'x:1', persistConversations: true };
    await store.save(settings, messages);
    writePreference('bounds', { x: -20, y: 17 });
    const reopened = open();
    await expect(reopened.settingsStore.load()).resolves.toEqual(settings);
    await expect(reopened.conversationStore.load()).resolves.toEqual(messages);
    expect(reopened.readPreference('bounds')).toEqual({ x: -20, y: 17 });
    expect(reopened.readPreference('missing')).toBeUndefined();
  });

  it('imports both legacy files once and retires the originals after commit', async () => {
    const legacySettings = { model: 'local:1', endpoint: 'https://invalid.example', persistConversations: true };
    await writeFile(join(dir, 'ai-settings.json'), JSON.stringify(legacySettings));
    await writeFile(join(dir, 'conversation.json'), JSON.stringify({ version: 1, messages }));
    const first = open();
    await expect(first.settingsStore.load()).resolves.toEqual({
      ...DEFAULT_AI_SETTINGS, model: 'local:1', persistConversations: true,
    });
    await expect(first.conversationStore.load()).resolves.toEqual(messages);
    await expect(readdir(dir)).resolves.toEqual([DATABASE_FILENAME]);
    await first.conversationStore.clear();
    await expect(open().conversationStore.load()).resolves.toEqual([]);
  });

  it('removes stale legacy history without importing it when saving was disabled', async () => {
    await writeFile(join(dir, 'ai-settings.json'), JSON.stringify(DEFAULT_AI_SETTINGS));
    await writeFile(join(dir, 'conversation.json'), JSON.stringify({ version: 1, messages }));
    const database = open();
    await database.settingsStore.save({ ...DEFAULT_AI_SETTINGS, persistConversations: true });
    await expect(database.conversationStore.load()).resolves.toEqual([]);
    await expect(readdir(dir)).resolves.toEqual([DATABASE_FILENAME]);
    expect((await readFile(join(dir, DATABASE_FILENAME))).includes(Buffer.from(messages[0]!.content))).toBe(false);
  });

  it('uses defaults for malformed settings and preserves unverified originals', async () => {
    await writeFile(join(dir, 'ai-settings.json'), '{ not json');
    const history = JSON.stringify({ version: 1, messages });
    await writeFile(join(dir, 'conversation.json'), history);
    const database = open();
    await expect(database.settingsStore.load()).resolves.toEqual(DEFAULT_AI_SETTINGS);
    await expect(database.conversationStore.load()).resolves.toEqual([]);
    await expect(readFile(join(dir, 'conversation.json'), 'utf8')).resolves.toEqual(history);
    await database.conversationStore.clear();
    await expect(readdir(dir)).resolves.not.toContain('conversation.json');
  });

  it('rolls back schema and import on read failure and retries successfully', async () => {
    await writeFile(join(dir, 'ai-settings.json'), JSON.stringify({ persistConversations: true }));
    const history = join(dir, 'conversation.json');
    await mkdir(history);
    expect(() => openDatabase(dir)).toThrow();
    await expect(readdir(dir)).resolves.toContain('ai-settings.json');
    const raw = new DatabaseSync(join(dir, DATABASE_FILENAME));
    try {
      expect(raw.prepare('PRAGMA user_version').get()?.user_version).toBe(0);
      expect(raw.prepare('SELECT name FROM sqlite_schema').all()).toEqual([]);
    } finally {
      raw.close();
    }
    await rm(history, { recursive: true });
    await writeFile(history, JSON.stringify({ version: 1, messages }));
    await expect(open().conversationStore.load()).resolves.toEqual(messages);
  });

  it('retries cleanup after a committed migration without re-importing history', async () => {
    open();
    const raw = new DatabaseSync(join(dir, DATABASE_FILENAME));
    try {
      raw.prepare('INSERT INTO legacy_cleanup VALUES (?)').run('conversation.json');
    } finally {
      raw.close();
    }
    await writeFile(join(dir, 'conversation.json'), JSON.stringify({ version: 1, messages }));
    const reopened = open();
    await reopened.settingsStore.save({ ...DEFAULT_AI_SETTINGS, persistConversations: true });
    await expect(reopened.conversationStore.load()).resolves.toEqual([]);
    await expect(readdir(dir)).resolves.toEqual([DATABASE_FILENAME]);
  });

  it('refuses a future schema before touching legacy files', async () => {
    const raw = new DatabaseSync(join(dir, DATABASE_FILENAME));
    raw.exec('PRAGMA user_version = 99');
    raw.close();
    await writeFile(join(dir, 'conversation.json'), 'untouched');
    expect(() => openDatabase(dir)).toThrow('schema version');
    await expect(readFile(join(dir, 'conversation.json'), 'utf8')).resolves.toBe('untouched');
  });

  it('rolls back the opt-in flag when the initial history cannot be persisted', async () => {
    const database = open();
    const raw = new DatabaseSync(join(dir, DATABASE_FILENAME));
    try {
      raw.exec("CREATE TRIGGER fail_insert BEFORE INSERT ON messages BEGIN SELECT RAISE(ABORT, 'test failure'); END");
      await expect(database.settingsStore.save({ ...DEFAULT_AI_SETTINGS, persistConversations: true }, messages)).rejects.toThrow();
      await expect(database.settingsStore.load()).resolves.toEqual(DEFAULT_AI_SETTINGS);
      expect(raw.prepare('SELECT count(*) AS total FROM messages').get()?.total).toBe(0);
    } finally {
      raw.close();
    }
  });
});
