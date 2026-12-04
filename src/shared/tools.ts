export const TOOL_NAMES = [
  'get_system_info', 'open_app', 'open_url', 'search_files',
  'capture_screen', 'click_screen', 'type_text', 'press_key',
] as const;
export type ToolName = typeof TOOL_NAMES[number];
export type ToolRisk = 'low' | 'medium' | 'high' | 'blocked';
export interface ToolPermissions { enabled: boolean; desktop: boolean }
export type ToolOutcome = 'ok' | 'denied' | 'blocked' | 'invalid' | 'failed' | 'timeout' | 'busy' | 'no-proposal' | 'no-model';
export interface ToolReceipt {
  outcome: ToolOutcome;
  name?: ToolName;
  lines?: string[];
  image?: string;
}
export interface AuditEntry {
  at: string;
  name: ToolName | 'unknown';
  risk: ToolRisk;
  outcome: ToolOutcome | 'approved';
}
export interface ToolsApi {
  preferences(): Promise<ToolPermissions>;
  configure(value: ToolPermissions): Promise<ToolPermissions>;
  request(text: string): Promise<ToolReceipt>;
  audit(): Promise<AuditEntry[]>;
}
export const TOOL_CHANNELS = {
  toolPreferences: 'tools:preferences', toolConfigure: 'tools:configure',
  toolRequest: 'tools:request', toolAudit: 'tools:audit',
} as const;
