import { randomUUID } from 'node:crypto';
import { MAX_NOTES, MAX_NOTE_LENGTH, type MemoryNote, type MemoryState } from '@shared/personal';
import type { CompanionDatabase } from '../database';

const key = 'personalMemory';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function noteText(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > MAX_NOTE_LENGTH * 3) return null;
  const text = raw.normalize('NFC').trim();
  return text && text.length <= MAX_NOTE_LENGTH && !text.includes('\0') ? text : null;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export class Memory {
  constructor(private readonly db: Pick<CompanionDatabase, 'readPreference' | 'writePreference'>) {}

  read(): MemoryState {
    const raw = this.db.readPreference(key);
    if (!record(raw)) return { enabled: false, useInChat: false, notes: [] };
    const notes: MemoryNote[] = [];
    if (Array.isArray(raw.notes)) {
      for (const item of raw.notes.slice(0, MAX_NOTES)) {
        if (!record(item) || typeof item.id !== 'string' || !uuid.test(item.id)) continue;
        const text = noteText(item.text);
        if (text && !notes.some((note) => note.id === item.id)) notes.push({ id: item.id, text });
      }
    }
    const enabled = raw.enabled === true;
    return { enabled, useInChat: enabled && raw.useInChat === true, notes };
  }

  change(request: unknown): MemoryState | null {
    if (!record(request)) return null;
    const next = this.read();
    const keys = Object.keys(request).sort().join(',');
    switch (request.action) {
      case 'enable':
        if (keys !== 'action,value' || typeof request.value !== 'boolean') return null;
        next.enabled = request.value;
        if (!next.enabled) next.useInChat = false;
        break;
      case 'useInChat':
        if (keys !== 'action,value' || !next.enabled || typeof request.value !== 'boolean') return null;
        next.useInChat = request.value;
        break;
      case 'add': {
        const text = noteText(request.text);
        if (keys !== 'action,text' || !next.enabled || !text || next.notes.length >= MAX_NOTES) return null;
        next.notes.push({ id: randomUUID(), text });
        break;
      }
      case 'edit': {
        const note = next.notes.find(({ id }) => id === request.id);
        const text = noteText(request.text);
        if (keys !== 'action,id,text' || !next.enabled || !note || !text) return null;
        note.text = text;
        break;
      }
      case 'remove': {
        const index = next.notes.findIndex(({ id }) => id === request.id);
        if (keys !== 'action,id' || index < 0) return null;
        next.notes.splice(index, 1);
        break;
      }
      case 'clear':
        if (keys !== 'action') return null;
        next.notes = [];
        break;
      default:
        return null;
    }
    this.db.writePreference(key, next);
    return next;
  }

  exportJson(): string {
    return JSON.stringify({ version: 1, notes: this.read().notes }, null, 2) + '\n';
  }

  /** Keep the latest complete notes within budget. The caller attaches them as user data. */
  context(): string[] {
    const state = this.read();
    if (!state.useInChat) return [];
    const selected: string[] = [];
    let remaining = 2000;
    for (const { text } of state.notes.slice().reverse()) {
      if (text.length > remaining) break;
      selected.unshift(text);
      remaining -= text.length;
    }
    return selected;
  }
}
