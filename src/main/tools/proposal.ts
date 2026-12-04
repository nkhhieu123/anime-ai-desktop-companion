import { parseLoopbackEndpoint, type AiSettings } from '@shared/ai';
import type { ToolPermissions } from '@shared/tools';
import { offeredTools } from './registry';

export async function proposeTool(text: string, settings: AiSettings, permissions: ToolPermissions, signal: AbortSignal): Promise<unknown> {
  const origin = parseLoopbackEndpoint(settings.endpoint);
  if (!origin || !settings.model) throw new Error('Model unavailable');
  const response = await fetch(origin + '/api/chat', {
    method: 'POST', redirect: 'error', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.model, stream: false, options: { num_predict: 512 }, tools: offeredTools(permissions),
      messages: [
        { role: 'system', content: 'Propose exactly one listed action matching the explicit request. For any other request return no tool call. The user will review the action locally.' },
        { role: 'user', content: text },
      ],
    }),
  });
  if (!response.ok || !response.body) throw new Error('Tool proposal unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 65_536) throw new Error('Tool response too large');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  const calls = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.message?.tool_calls;
  return Array.isArray(calls) && calls.length === 1 ? calls[0]?.function : undefined;
}
