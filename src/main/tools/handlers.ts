import { desktopCapturer, dialog, screen, shell, type BrowserWindow } from 'electron';
import { arch, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { createTranslator, resolveUiLocale } from '@shared/i18n';
import { TOOL_CHANNELS, TOOL_NAMES, type AuditEntry, type ToolPermissions, type ToolReceipt } from '@shared/tools';
import type { AiSettings } from '@shared/ai';
import type { CompanionDatabase } from '../database';
import type { IpcRouter } from '../ipc/router';
import { DEFINITIONS, parseToolCall, type ToolCall } from './registry';
import { proposeTool } from './proposal';
import { searchFiles } from './search';
import { editNotepad } from './notepad';

const OFF: ToolPermissions = { enabled: false, desktop: false };
function permissions(v: unknown): ToolPermissions | null {
  if (!v || typeof v !== 'object' || !('enabled' in v) || !('desktop' in v) ||
    typeof v.enabled !== 'boolean' || typeof v.desktop !== 'boolean' || Object.keys(v).length !== 2) return null;
  return { enabled: v.enabled, desktop: v.enabled && v.desktop };
}

async function execute(call: ToolCall, win: BrowserWindow, signal: AbortSignal): Promise<ToolReceipt> {
  signal.throwIfAborted();
  const { name, args } = call;
  const ok: ToolReceipt = { name, outcome: 'ok' };
  switch (name) {
    case 'get_system_info': return { ...ok, lines: [process.platform, release(), arch(), Math.round(totalmem() / 1024 ** 3) + ' GiB'] };
    case 'open_app': {
      const file = args.app_id === 'notepad' ? 'notepad.exe' : 'calc.exe';
      const error = await shell.openPath(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', file));
      return error ? { name, outcome: 'failed' } : ok;
    }
    case 'open_url': await shell.openExternal(String(args.url)); return ok;
    case 'search_files': {
      const picked = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
      if (picked.canceled || !picked.filePaths[0]) return { name, outcome: 'denied' };
      return { ...ok, lines: await searchFiles(picked.filePaths[0], String(args.query), signal) };
    }
    case 'capture_screen': {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1024, height: 768 } });
      const source = sources.find(s => s.display_id === String(screen.getPrimaryDisplay().id));
      if (!source || source.thumbnail.isEmpty()) return { name, outcome: 'failed' };
      return { ...ok, image: source.thumbnail.toDataURL() };
    }
    default: await editNotepad(call, signal); return ok;
  }
}

export function registerTools(router: IpcRouter, db: CompanionDatabase, chat: () => BrowserWindow | null,
  settings: () => AiSettings, locale: () => string) {
  const get = () => permissions(db.readPreference('toolPermissions')) ?? OFF;
  let active: AbortController | null = null;
  const cancel = () => active?.abort();
  const audit = (): AuditEntry[] => {
    const raw = db.readPreference('toolAudit');
    return Array.isArray(raw) ? raw.filter(e => e && (e.name === 'unknown' || TOOL_NAMES.includes(e.name)) &&
      typeof e.at === 'string' && typeof e.outcome === 'string').slice(-100) : [];
  };
  const record = (call: ToolCall | null, outcome: AuditEntry['outcome']) => {
    const entry: AuditEntry = { at: new Date().toISOString(), name: call?.name ?? 'unknown',
      risk: call ? DEFINITIONS[call.name].risk : 'blocked', outcome };
    db.writePreference('toolAudit', [...audit().slice(-99), entry]);
  };
  router.handle(TOOL_CHANNELS.toolPreferences, (_, args) => args.length ? OFF : get(), OFF);
  router.handle(TOOL_CHANNELS.toolAudit, (_, args) => args.length ? [] : audit(), []);
  router.handle(TOOL_CHANNELS.toolConfigure, (_, args) => {
    const next = args.length === 1 && permissions(args[0]);
    if (!next) return get();
    cancel();
    db.writePreference('toolPermissions', next);
    return next;
  }, OFF);
  router.handle<ToolReceipt>(TOOL_CHANNELS.toolRequest, async (_, args) => {
    const win = chat();
    const text = args[0];
    if (args.length !== 1 || typeof text !== 'string' || !text.trim() || text.length > 2000) return { outcome: 'invalid' };
    if (!get().enabled || !win) { record(null, 'blocked'); return { outcome: 'blocked' }; }
    if (active) return { outcome: 'busy' };
    if (!settings().model) return { outcome: 'no-model' };
    active = new AbortController();
    const signal = AbortSignal.any([active.signal, AbortSignal.timeout(120_000)]);
    let call: ToolCall | null = null;
    let result: ToolReceipt;
    try {
      const proposed = await proposeTool(text, settings(), get(), signal);
      call = parseToolCall(proposed);
      if (!call) result = { outcome: proposed ? 'blocked' : 'no-proposal' };
      else if (!get().enabled || (DEFINITIONS[call.name].risk === 'high' && !get().desktop)) result = { name: call.name, outcome: 'blocked' };
      else {
        signal.throwIfAborted();
        const t = createTranslator(resolveUiLocale(locale()));
        const consent = await dialog.showMessageBox(win, { type: 'question', title: t('tools.title'),
          message: t('tools.confirm'), detail: [t(`tool.${call.name}`), JSON.stringify(call.args, null, 2)].join('\n'),
          buttons: [t('tools.deny'), t('tools.allow')], cancelId: 0, defaultId: 0, signal });
        signal.throwIfAborted();
        if (consent.response !== 1 || win.isDestroyed()) result = { name: call.name, outcome: 'denied' };
        else {
          record(call, 'approved');
          const running = execute(call, win, signal);
          result = await Promise.race([running, new Promise<never>((_, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), { once: true }))]);
        }
      }
    } catch { result = { name: call?.name, outcome: signal.aborted ? 'timeout' : 'failed' }; }
    finally { active = null; }
    record(call, result.outcome);
    return result;
  }, { outcome: 'blocked' });
  return cancel;
}
