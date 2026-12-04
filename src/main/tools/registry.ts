import { TOOL_NAMES, type ToolName, type ToolPermissions, type ToolRisk } from '@shared/tools';

type ValueRule = { type: 'string'; enum?: string[]; maxLength?: number; minLength?: number } |
  { type: 'integer'; minimum: number; maximum: number };
interface Definition {
  risk: Exclude<ToolRisk, 'blocked'>;
  description: string;
  properties: Record<string, ValueRule>;
}
const coordinate: ValueRule = { type: 'integer', minimum: -100_000, maximum: 100_000 };
const string = (maxLength: number): ValueRule => ({ type: 'string', minLength: 1, maxLength });
const choices = (...values: string[]): ValueRule => ({ type: 'string', enum: values });
export const DEFINITIONS: Record<ToolName, Definition> = {
  get_system_info: { risk: 'low', description: 'Report OS, CPU architecture, and installed RAM.', properties: {} },
  open_app: { risk: 'medium', description: 'Launch an allowlisted Windows application.', properties: { app_id: choices('notepad', 'calculator') } },
  open_url: { risk: 'medium', description: 'Open a complete HTTP or HTTPS URL in the default browser.', properties: { url: string(2048) } },
  search_files: { risk: 'medium', description: 'Find filenames containing a literal query in a folder the user picks.', properties: { query: string(100) } },
  capture_screen: { risk: 'high', description: 'Show the user a local preview of the primary display.', properties: {} },
  click_screen: { risk: 'high', description: 'Place the caret in the visible Notepad editor at physical screen coordinates.', properties: { x: coordinate, y: coordinate } },
  type_text: { risk: 'high', description: 'Insert one line of plain text into the single open Notepad editor.', properties: { text: string(500) } },
  press_key: { risk: 'high', description: 'Move the caret in the single Notepad editor.', properties: { key: choices('Left', 'Right', 'Up', 'Down', 'Home', 'End') } },
};

export function offeredTools(permissions: ToolPermissions) {
  if (!permissions.enabled) return [];
  return TOOL_NAMES.filter((name) => permissions.desktop || DEFINITIONS[name].risk !== 'high').map((name) => {
    const { description, properties } = DEFINITIONS[name];
    return { type: 'function', function: { name, description, parameters: {
      type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
    } } };
  });
}

export interface ToolCall { name: ToolName; args: Record<string, string | number> }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const hidden = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** Only native structured tool calls enter here. Ordinary response text is never parsed as a command. */
export function parseToolCall(input: unknown): ToolCall | null {
  if (!record(input) || typeof input.name !== 'string' || !Object.hasOwn(DEFINITIONS, input.name) || !record(input.arguments)) return null;
  const name = input.name as ToolName;
  const schema = DEFINITIONS[name].properties;
  if (Object.keys(input.arguments).length !== Object.keys(schema).length) return null;
  const args: ToolCall['args'] = {};
  for (const [key, rule] of Object.entries(schema)) {
    const value = input.arguments[key];
    if (rule.type === 'integer') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < rule.minimum || value > rule.maximum) return null;
      args[key] = value;
    } else {
      if (typeof value !== 'string' || !value.trim() || hidden.test(value) ||
          (rule.maxLength && value.length > rule.maxLength) || (rule.enum && !rule.enum.includes(value))) return null;
      args[key] = value.normalize('NFC');
    }
  }
  if (name === 'search_files' && (/[\\/:*?"<>|]/.test(String(args.query)) || args.query === '..' || args.query === '.')) return null;
  if (name === 'open_url') {
    try {
      const url = new URL(String(args.url));
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || !url.hostname) return null;
      args.url = url.href;
    } catch { return null; }
  }
  return { name, args };
}
