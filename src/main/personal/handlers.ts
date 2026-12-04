import { app, dialog, nativeImage } from 'electron';
import { exportMemoryFile } from './export';
import { PACK_CHANGED, PERSONAL_IPC as C, type AvatarPack, type FileResult } from '@shared/personal';
import type { CompanionDatabase } from '../database';
import type { IpcRouter } from '../ipc/router';
import type { WindowManager } from '../windows/window-manager';
import { importAvatarPack, restoreAvatarPack } from './avatar-pack';
import type { Memory } from './memory';
import { startupSettings } from './startup';

export function registerPersonal(router: IpcRouter, windows: WindowManager, db: CompanionDatabase, memory: Memory): void {
  const startup = startupSettings(app, process.platform, process.execPath, app.isPackaged ? undefined : app.getAppPath());
  let pack = restoreAvatarPack(db.readPreference('avatarPack'));
  const setPack = (next: AvatarPack | null) => {
    db.writePreference('avatarPack', next);
    pack = next;
    for (const win of [windows.avatarWindow, windows.chatWindow]) {
      if (win && !win.isDestroyed()) win.webContents.send(PACK_CHANGED, pack);
    }
  };
  let pickerOpen = false;
  const pick = async (action: () => Promise<FileResult>): Promise<FileResult> => {
    if (pickerOpen) return 'failed';
    pickerOpen = true;
    try { return await action(); }
    catch { return 'failed'; }
    finally { pickerOpen = false; }
  };
  router.handle(C.memoryRead, (_, args) => args.length ? null : memory.read(), null);
  router.handle(C.memoryChange, (_, args) => args.length === 1 ? memory.change(args[0]) : null, null);
  router.handle(C.startupRead, (_, args) => args.length ? null : startup.read(), null);
  router.handle(C.startupChange, (_, args) => args.length === 1 ? startup.set(args[0]) : null, null);
  router.handle(C.packRead, (_, args) => args.length ? null : pack, null);
  router.handle(C.packReset, (_, args) => {
    if (args.length || pickerOpen) return false;
    setPack(null);
    return true;
  }, false);
  router.handle<FileResult>(C.packPick, (_, args) => pick(async () => {
    const chat = windows.chatWindow;
    if (args.length || !chat || chat.isDestroyed()) return 'failed';
    const file = await dialog.showOpenDialog(chat, { properties: ['openFile'], filters: [{ name: 'Avatar manifest', extensions: ['json'] }] });
    if (file.canceled || !file.filePaths[0]) return 'cancelled';
    const next = await importAvatarPack(file.filePaths[0], (bytes) => nativeImage.createFromBuffer(bytes).toPNG());
    setPack(next);
    return 'done';
  }), 'failed');
  router.handle<FileResult>(C.memoryExport, (_, args) => pick(async () => {
    const chat = windows.chatWindow;
    if (args.length || !chat || chat.isDestroyed()) return 'failed';
    const file = await dialog.showSaveDialog(chat, { defaultPath: 'companion-memory.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (file.canceled || !file.filePath) return 'cancelled';
    await exportMemoryFile(file.filePath, memory.exportJson());
    return 'done';
  }), 'failed');
}
