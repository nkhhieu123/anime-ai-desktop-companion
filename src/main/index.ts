import { registerPersonal } from './personal/handlers';
import { Memory } from './personal/memory';
import { registerTools } from './tools/handlers';
import { registerDictation } from './voice/stt-ipc';
import { createSmokeStt } from './testing/smoke-stt';
import { IPC } from '@shared/ipc';
import { TTS_IDLE, type TtsVoicesResult } from '@shared/tts';
import { SapiTtsEngine } from './voice/tts-engine';
import { TtsService } from './voice/tts-service';
import { app, globalShortcut, type BrowserWindow } from 'electron';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHAT_EVENT_CHANNEL, DESKTOP_CHANGED_CHANNEL } from '@shared/ipc';
import { applyDesktopPatch, readDesktopSettings } from '@shared/desktop';
import type { WindowRole } from '@shared/ipc';
import { hardenApp } from './security/harden';
import { isTrustedRendererUrl } from './security/trusted-origin';
import { AiService } from './ai/ai-service';
import { OllamaProvider } from './ai/ollama-provider';
import { openDatabase } from './database';
import { WindowManager } from './windows/window-manager';
import { parseAvatarBounds } from './windows/drag';
import { IpcRouter } from './ipc/router';
import { registerIpcHandlers } from './ipc/handlers';
import { createTray } from './tray';
import { runSmokeTest } from './smoke-test';
import { configureLogging, log, setLogLevel } from './log';

const TOGGLE_SHORTCUT = 'CommandOrControl+Alt+A';

declare const __SMOKE_BUILD__: boolean;
const isSmokeTest = __SMOKE_BUILD__ && process.argv.includes('--smoke-test');
const devServerUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
const rendererDir = join(__dirname, '../renderer');
const preloadPath = join(__dirname, '../preload/index.cjs');

const isTrustedUrl = (url: string): boolean =>
  isTrustedRendererUrl(url, {
    devServerUrl,
    rendererDir,
    caseInsensitive: process.platform === 'win32',
  });

async function loadPage(window: BrowserWindow, page: WindowRole): Promise<void> {
  if (devServerUrl) await window.loadURL(`${devServerUrl}/${page}.html`);
  else await window.loadFile(join(rendererDir, `${page}.html`));
}

// Windows notifications and taskbar grouping.
app.setAppUserModelId('com.animecompanion.desktop');

if (!app.requestSingleInstanceLock()) {
  // A smoke test that can't take the lock tested nothing; it must not look like a pass.
  if (isSmokeTest) {
    console.error('Smoke test: another instance is running, close it first.');
    app.exit(1);
  } else {
    app.quit();
  }
} else {
  try {
    start();
  } catch (error) {
    log.error('startup failed', { error: String(error) });
    app.exit(1);
  }
}

function start(): void {
  const dataDir = isSmokeTest
    ? mkdtempSync(join(tmpdir(), 'companion-smoke-'))
    : app.getPath('userData');
  const database = openDatabase(dataDir);
  const memory = new Memory(database);
  let settings = readDesktopSettings(database.readPreference('desktop'));
  if (!settings.hardwareAcceleration) app.disableHardwareAcceleration();
  configureLogging(join(dataDir, 'logs'), settings.logLevel);
  const getLocale = () => settings.uiLanguage === 'system' ? app.getLocale() : settings.uiLanguage;
  let dictation: ReturnType<typeof registerDictation> | undefined;
  if (isSmokeTest) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  hardenApp(isTrustedUrl, wc => !!wc && wc === windows.chatWindow?.webContents && !!dictation?.canRequestMicrophone());

  let cancelTools: (() => void) | undefined;
  const windows = new WindowManager({
    preloadPath,
    allowDevTools: !app.isPackaged,
    loadPage,
    onChatClosed: () => { cancelTools?.(); ai?.cancelAll(); speech.stop(); dictation?.cancel(); },
    loadAvatarBounds: () => parseAvatarBounds(database.readPreference('avatarBounds')),
    saveAvatarBounds: (bounds) => database.writePreference('avatarBounds', bounds),
    getAvatarScale: () => settings.avatarScale,
  });
  const router = new IpcRouter({ roleOf: (wc) => windows.roleOf(wc), isTrustedUrl });

  const engine = new SapiTtsEngine();
  const speech = new TtsService({
    engine, load: () => database.readPreference('speech'),
    save: (value) => database.writePreference('speech', value),
    emit: (status) => {
      for (const win of [windows.avatarWindow, windows.chatWindow]) {
        if (win && !win.isDestroyed()) win.webContents.send('tts:changed', status);
      }
    },
  });
  const readLatest = (automatic = false) => {
    const last = ai?.getHistory().at(-1);
    if (last?.role === 'assistant') void speech.read(last.content, getLocale(), automatic);
  };
  let tray: ReturnType<typeof createTray> | null = null;
  let ai: AiService | null = null;

  app.on('second-instance', () => windows.showAvatar());

  // The app lives in the tray; closing windows must not quit it.
  app.on('window-all-closed', () => {
    /* keep running */
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    ai?.cancelAll();
    dictation?.cancel();
    engine.dispose();
    router.dispose();
    tray?.tray.destroy();
    database.close();
  });

  app
    .whenReady()
    .then(async () => {
      ai = new AiService({
        getMemoryContext: () => memory.context(),
        settingsStore: database.settingsStore,
        conversationStore: database.conversationStore,
        createProvider: (endpoint) => new OllamaProvider(endpoint),
        uiLocale: getLocale,
        emit: (event) => {
          if (event.type === 'done') readLatest(true);
          const chat = windows.chatWindow;
          if (chat && !chat.isDestroyed()) chat.webContents.send(CHAT_EVENT_CHANNEL, event);
        },
      });
      await ai.init();
      registerPersonal(router, windows, database, memory);
      const service = ai;
      cancelTools = registerTools(router, database, () => windows.chatWindow, () => service.getSettings(), getLocale);
      dictation = registerDictation(router, windows, database, isSmokeTest ? createSmokeStt(dataDir, database) : undefined);
      router.handle(IPC.ttsGet, (_, args) => !args.length ? speech.getSettings() : null, null);
      router.handle(IPC.ttsUpdate, (_, args) => args.length === 1 ? speech.updateSettings(args[0]) : null, null);
      router.handle<TtsVoicesResult>(IPC.ttsList, async (_, args) => args.length ? { ok: false } : { ok: true, voices: await speech.listVoices() }, { ok: false });
      router.handle(IPC.ttsStatus, (_, args) => args.length ? TTS_IDLE : speech.getStatus(), TTS_IDLE);
      router.on(IPC.ttsRead, (_, args) => { if (!args.length) readLatest(); });
      router.on(IPC.ttsStop, (_, args) => { if (!args.length) speech.stop(); });
      registerIpcHandlers(router, windows, ai, {
        get: () => settings,
        update(patch) {
          const result = applyDesktopPatch(settings, patch);
          if (!result.ok) return result;
          const previous = settings;
          database.writePreference('desktop', result.settings);
          settings = result.settings;
          setLogLevel(settings.logLevel);
          if (settings.avatarScale !== previous.avatarScale) windows.setAvatarScale(settings.avatarScale);
          if (settings.uiLanguage !== previous.uiLanguage) tray?.rebuild();
          for (const win of [windows.avatarWindow, windows.chatWindow]) {
            if (win && !win.isDestroyed()) win.webContents.send(DESKTOP_CHANGED_CHANNEL, settings);
          }
          return result;
        },
      });

      tray = createTray(windows, getLocale);
      const shortcutRegistered = globalShortcut.register(TOGGLE_SHORTCUT, () =>
        windows.toggleAvatar(),
      );
      if (!shortcutRegistered) {
        log.warn('global shortcut unavailable', { accelerator: TOGGLE_SHORTCUT });
      }
      if (isSmokeTest) {
        const code = await runSmokeTest(windows, { tray: tray.tray, shortcutRegistered, dataDir });
        database.close();
        rmSync(dataDir, { recursive: true, force: true });
        app.exit(code);
        return;
      }
      await windows.createAvatar();
      log.info('companion started', { version: app.getVersion(), dev: !!devServerUrl });
    })
    .catch((error: unknown) => {
      log.error('startup failed', { error: String(error) });
      app.exit(1);
    });
}
