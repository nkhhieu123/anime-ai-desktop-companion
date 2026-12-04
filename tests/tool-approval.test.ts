import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '@shared/ai';
import { TOOL_CHANNELS, type ToolReceipt } from '@shared/tools';
import { registerTools } from '../src/main/tools/handlers';

const effects = vi.hoisted(() => ({ confirm: vi.fn(), open: vi.fn() }));
vi.mock('electron', () => ({
  dialog: { showMessageBox: effects.confirm }, shell: { openExternal: effects.open },
}));

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each([0, 1])('honours native confirmation response %i before opening a URL', async response => {
  const calls = new Map<string, (role: string, args: unknown[]) => Promise<ToolReceipt>>();
  const values = new Map<string, unknown>([['toolPermissions', { enabled:true, desktop:false }]]);
  const action = { function: {name:'open_url', arguments:{ url:'https://example.org/' }} };
  const fetch = vi.fn(async () => Response.json({message:{tool_calls:[action]}}));
  vi.stubGlobal('fetch',fetch);
  effects.confirm.mockResolvedValue({ response });
  registerTools({ handle: (key: string, handler: never) => calls.set(key, handler) } as never,
    { readPreference: (key: string) => values.get(key), writePreference: (key: string,v:unknown) => values.set(key,v) } as never,
    () => ({isDestroyed:()=>false}) as never, () => ({...DEFAULT_AI_SETTINGS,model:'local'}), () => 'vi-VN');
  const result = await calls.get(TOOL_CHANNELS.toolRequest)!('chat',['Open example.org']);
  expect(result.outcome).toBe(response ? 'ok' : 'denied');
  expect(effects.confirm).toHaveBeenCalledOnce();
  expect(effects.open).toHaveBeenCalledTimes(response);
  expect(JSON.stringify(values.get('toolAudit'))).not.toContain('example.org');
});
