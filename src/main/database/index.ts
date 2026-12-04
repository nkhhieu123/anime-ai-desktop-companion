import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AiSettings, ConversationMessage } from '@shared/ai';
import { MAX_STORED_MESSAGES } from '../ai/conversation';
import { parseStoredConversation, parseStoredSettings, type ConversationStore, type SettingsStore } from '../ai/stores';
import { log } from '../log';

export const DATABASE_FILENAME = 'companion.sqlite';
const LEGACY_SETTINGS = 'ai-settings.json';
const LEGACY_CONVERSATION = 'conversation.json';

export interface CompanionDatabase {
  settingsStore: SettingsStore;
  conversationStore: ConversationStore;
  readPreference(key: string): unknown;
  writePreference(key: string, value: unknown): void;
  close(): void;
}

function transaction(db: DatabaseSync, operation: () => void): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    operation();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** An unreadable file must abort migration so a retry can recover the original data. */
function readLegacy(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    if (error instanceof SyntaxError) {
      log.warn('invalid legacy JSON retained for recovery');
      return null;
    }
    throw error;
  }
}

function writeSettings(db: DatabaseSync, settings: AiSettings): void {
  db.prepare('INSERT OR REPLACE INTO ai_settings(id, value) VALUES (1, ?)').run(JSON.stringify(settings));
}

function replaceMessages(db: DatabaseSync, messages: readonly ConversationMessage[]): void {
  db.exec('DELETE FROM messages');
  const insert = db.prepare('INSERT INTO messages(role, content, at, cancelled) VALUES (?, ?, ?, ?)');
  for (const { role, content, at, cancelled } of messages.slice(-MAX_STORED_MESSAGES)) {
    insert.run(role, content, at, cancelled ? 1 : 0);
  }
}

function migrate(db: DatabaseSync, dataDir: string): void {
  // user_version is SQLite's application schema version; schema_version is reserved by SQLite.
  const version = db.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 1) return;
  if (version !== 0) throw new Error('Unsupported companion database schema version');
  transaction(db, () => {
    db.exec(`
      CREATE TABLE ai_settings(id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL);
      CREATE TABLE preferences(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE messages(
        id INTEGER PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        at TEXT NOT NULL,
        cancelled INTEGER NOT NULL CHECK (cancelled IN (0, 1))
      );
      CREATE TABLE legacy_cleanup(filename TEXT PRIMARY KEY);
    `);
    const cleanup = db.prepare('INSERT INTO legacy_cleanup VALUES (?)');
    const source = readLegacy(join(dataDir, LEGACY_SETTINGS));
    const settings = parseStoredSettings(source);
    writeSettings(db, settings);
    const hasSettings = source !== null && typeof source === 'object' && !Array.isArray(source);
    if (hasSettings) cleanup.run(LEGACY_SETTINGS);

    if (settings.persistConversations) {
      const legacy = readLegacy(join(dataDir, LEGACY_CONVERSATION));
      const messages = parseStoredConversation(legacy);
      if (messages) {
        replaceMessages(db, messages);
        cleanup.run(LEGACY_CONVERSATION);
      }
    } else if (source === undefined || (hasSettings && (source as Partial<AiSettings>).persistConversations === false)) {
      // Remove any stale conversation without reading its contents.
      cleanup.run(LEGACY_CONVERSATION);
    }
    db.exec('PRAGMA user_version = 1');
  });
}

function cleanupImportedFiles(db: DatabaseSync, dataDir: string): void {
  // The cleanup list commits with the import. A crash between commit and unlink retries
  // deletion on next startup without importing a second copy or resurrecting old history.
  for (const name of [LEGACY_SETTINGS, LEGACY_CONVERSATION]) {
    if (!db.prepare('SELECT 1 FROM legacy_cleanup WHERE filename = ?').get(name)) continue;
    rmSync(join(dataDir, name), { force: true });
    db.prepare('DELETE FROM legacy_cleanup WHERE filename = ?').run(name);
  }
}

function decodeJson(value: unknown): unknown {
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

export function openDatabase(dataDir: string): CompanionDatabase {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, DATABASE_FILENAME));
  try {
    db.exec('PRAGMA secure_delete = ON; PRAGMA busy_timeout = 3000');
    migrate(db, dataDir);
    cleanupImportedFiles(db, dataDir);
    const readSettings = db.prepare('SELECT value FROM ai_settings WHERE id = 1');
    const loadSettings = () => parseStoredSettings(decodeJson(readSettings.get()?.value));
    // An invalid legacy history is retained for recovery only until the user clears
    // history or turns persistence off. Delete it before acknowledging either action.
    const deleteLegacyHistory = () => rmSync(join(dataDir, LEGACY_CONVERSATION), { force: true });
    return {
      settingsStore: {
        load: async () => loadSettings(),
        save: async (settings, history) => {
          transaction(db, () => {
            const wasPersisting = loadSettings().persistConversations;
            writeSettings(db, settings);
            if (!settings.persistConversations) {
              if (wasPersisting) deleteLegacyHistory();
              db.exec('DELETE FROM messages');
            } else if (history !== undefined) {
              replaceMessages(db, history);
            }
          });
        },
      },
      conversationStore: {
        load: async () => {
          if (!loadSettings().persistConversations) return [];
          const rows = db.prepare('SELECT role, content, at, cancelled FROM messages ORDER BY id DESC LIMIT ?')
            .all(MAX_STORED_MESSAGES).reverse();
          const messages = rows.map((row) => ({ ...row, cancelled: row.cancelled === 1 }));
          return parseStoredConversation({ version: 1, messages }) ?? [];
        },
        save: async (messages) => {
          transaction(db, () => {
            if (loadSettings().persistConversations) replaceMessages(db, messages);
          });
        },
        clear: async () => {
          deleteLegacyHistory();
          db.exec('DELETE FROM messages');
        },
      },
      readPreference: (key) => decodeJson(db.prepare('SELECT value FROM preferences WHERE key = ?').get(key)?.value),
      writePreference: (key, value) => {
        db.prepare('INSERT OR REPLACE INTO preferences(key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
      },
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
