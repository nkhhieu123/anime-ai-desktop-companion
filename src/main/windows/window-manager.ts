import { BrowserWindow, screen, type WebContents } from 'electron';
import type { ScreenPoint, WindowRole } from '@shared/ipc';
import { secureWebPreferences } from '../security/web-preferences';
import { clampToArea, computeDragPosition, restoreAvatarBounds, sameBounds, type AvatarScale, type Rect } from './drag';
import { log } from '../log';

export const CHAT_SIZE = { width: 380, height: 560 } as const;

export interface WindowManagerOptions {
  preloadPath: string;
  allowDevTools: boolean;
  loadPage(window: BrowserWindow, page: WindowRole): Promise<void>;
  onChatClosed(): void;
  getAvatarScale(): AvatarScale;
  loadAvatarBounds(): Rect | null;
  saveAvatarBounds(bounds: Rect): void;
}

interface DragState {
  windowStart: ScreenPoint;
  pointerStart: ScreenPoint;
}

function workAreas(): Rect[] {
  return screen.getAllDisplays().map((display) => display.workArea);
}

export class WindowManager {
  private avatar: BrowserWindow | null = null;
  private chat: BrowserWindow | null = null;
  private drag: DragState | null = null;
  private savedBounds: Rect | null = null;

  constructor(private readonly options: WindowManagerOptions) {}

  get avatarWindow(): BrowserWindow | null {
    return this.avatar;
  }

  get chatWindow(): BrowserWindow | null {
    return this.chat;
  }

  /** Maps a sender back to the role of the window that owns it. */
  roleOf(contents: WebContents): WindowRole | null {
    if (this.avatar && !this.avatar.isDestroyed() && this.avatar.webContents.id === contents.id) {
      return 'avatar';
    }
    if (this.chat && !this.chat.isDestroyed() && this.chat.webContents.id === contents.id) {
      return 'chat';
    }
    return null;
  }

  async createAvatar(): Promise<BrowserWindow> {
    if (this.avatar && !this.avatar.isDestroyed()) return this.avatar;

    const primary = screen.getPrimaryDisplay().workArea;
    this.savedBounds = this.options.loadAvatarBounds();
    const bounds = restoreAvatarBounds(this.savedBounds, this.options.getAvatarScale(), workAreas(), primary);

    const win = new BrowserWindow({
      ...bounds,
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      show: false,
      title: 'Companion',
      webPreferences: secureWebPreferences(this.options.preloadPath, this.options.allowDevTools),
    });
    // 'floating' keeps it above normal windows without fighting full-screen apps.
    win.setAlwaysOnTop(true, 'floating');
    win.setVisibleOnAllWorkspaces(true);
    const recoverBounds = (): void => this.setAvatarScale(this.options.getAvatarScale());
    screen.on('display-removed', recoverBounds);
    screen.on('display-metrics-changed', recoverBounds);
    win.on('moved', () => { if (!this.drag) this.persistBounds(); });
    win.on('close', () => this.persistBounds());
    win.once('ready-to-show', () => win.showInactive());
    win.on('closed', () => {
      screen.removeListener('display-removed', recoverBounds);
      screen.removeListener('display-metrics-changed', recoverBounds);
      this.avatar = null;
      this.drag = null;
    });

    this.avatar = win;
    await this.options.loadPage(win, 'avatar');
    return win;
  }

  showAvatar(): void {
    if (!this.avatar || this.avatar.isDestroyed()) {
      void this.createAvatar();
      return;
    }
    this.avatar.showInactive();
  }

  hideAvatar(): void {
    this.dragEnd();
    this.avatar?.hide();
  }

  toggleAvatar(): void {
    if (this.avatar && !this.avatar.isDestroyed() && this.avatar.isVisible()) this.hideAvatar();
    else this.showAvatar();
  }

  isAvatarVisible(): boolean {
    return !!this.avatar && !this.avatar.isDestroyed() && this.avatar.isVisible();
  }

  async openChat(): Promise<BrowserWindow> {
    if (this.chat && !this.chat.isDestroyed()) {
      this.chat.show();
      this.chat.focus();
      return this.chat;
    }

    const win = new BrowserWindow({
      ...CHAT_SIZE,
      ...this.chatPosition(),
      minWidth: 320,
      minHeight: 420,
      show: false,
      title: 'Anime AI Companion',
      backgroundColor: '#1d1b26',
      autoHideMenuBar: true,
      webPreferences: secureWebPreferences(this.options.preloadPath, this.options.allowDevTools),
    });
    win.setMenu(null);
    win.once('ready-to-show', () => {
      win.show();
      win.focus();
    });
    win.on('closed', () => {
      this.chat = null;
      this.options.onChatClosed();
    });

    this.chat = win;
    await this.options.loadPage(win, 'chat');
    return win;
  }

  closeChat(): void {
    this.chat?.close();
  }

  dragStart(pointer: ScreenPoint): void {
    if (!this.avatar || this.avatar.isDestroyed()) return;
    const [x = 0, y = 0] = this.avatar.getPosition();
    this.drag = { windowStart: { x, y }, pointerStart: pointer };
  }

  dragMove(pointer: ScreenPoint): void {
    if (!this.drag || !this.avatar || this.avatar.isDestroyed()) return;
    const next = computeDragPosition(
      this.drag.windowStart,
      this.drag.pointerStart,
      pointer,
      this.avatar.getBounds(),
      workAreas(),
    );
    this.avatar.setPosition(next.x, next.y);
  }

  dragEnd(): void {
    if (this.drag) this.persistBounds();
    this.drag = null;
  }

  setAvatarScale(scale: AvatarScale): void {
    if (!this.avatar || this.avatar.isDestroyed()) return;
    this.drag = null;
    const current = this.avatar.getBounds();
    const next = restoreAvatarBounds(current, scale, workAreas(), screen.getPrimaryDisplay().workArea);
    if (!sameBounds(current, next)) this.avatar.setBounds(next);
    this.persistBounds();
  }

  private persistBounds(): void {
    if (!this.avatar || this.avatar.isDestroyed()) return;
    const bounds = this.avatar.getBounds();
    if (sameBounds(this.savedBounds, bounds)) return;
    try {
      this.options.saveAvatarBounds(bounds);
      this.savedBounds = bounds;
    } catch {
      log.warn('could not save avatar bounds');
    }
  }

  /** Place chat to the left of the avatar when possible, inside the same display. */
  private chatPosition(): ScreenPoint {
    const fallbackArea = screen.getPrimaryDisplay().workArea;
    if (!this.avatar || this.avatar.isDestroyed()) {
      return clampToArea(
        { x: fallbackArea.x + fallbackArea.width - CHAT_SIZE.width - 24, y: fallbackArea.y + 24 },
        CHAT_SIZE,
        fallbackArea,
      );
    }
    const bounds = this.avatar.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const target = {
      x: bounds.x - CHAT_SIZE.width - 12,
      y: bounds.y + bounds.height - CHAT_SIZE.height,
    };
    return clampToArea(target, CHAT_SIZE, area);
  }
}
