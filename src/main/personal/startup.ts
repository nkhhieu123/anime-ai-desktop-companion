import type { StartupState } from '@shared/personal';

interface LoginItems {
  getLoginItemSettings(options: { path: string; args: string[] }): { openAtLogin: boolean };
  setLoginItemSettings(options: { openAtLogin: boolean; enabled: boolean; path: string; args: string[] }): void;
}

export function startupSettings(app: LoginItems, platform: string, exe: string, projectPath?: string) {
  // The development executable needs the project as its first argument on Windows.
  const options = { path: exe, args: projectPath ? ['"' + projectPath + '"'] : [] };
  const read = (): StartupState => ({
    supported: platform === 'win32',
    enabled: platform === 'win32' && app.getLoginItemSettings(options).openAtLogin,
  });
  return {
    read,
    set(value: unknown): StartupState | null {
      if (platform !== 'win32' || typeof value !== 'boolean') return null;
      app.setLoginItemSettings({ ...options, openAtLogin: value, enabled: value });
      const result = read();
      return result.enabled === value ? result : null;
    },
  };
}
