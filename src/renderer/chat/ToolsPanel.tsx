import { useEffect, useState } from 'react';
import type { Translator } from '@shared/i18n';
import type { AuditEntry, ToolPermissions, ToolReceipt } from '@shared/tools';

export function ToolsPanel({ t }: { t: Translator }) {
  const api = window.companion.tools;
  const [permissions, setPermissions] = useState<ToolPermissions>({ enabled: false, desktop: false });
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ToolReceipt>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.preferences().then(setPermissions); void api.audit().then(setAudit); }, [api]);
  const run = async () => {
    setBusy(true);
    setResult(undefined);
    try { setResult(await api.request(text)); setAudit(await api.audit()); }
    catch { setResult({ outcome: 'failed' }); }
    finally { setBusy(false); }
  };
  return <fieldset className="desktop-settings"><legend>{t('tools.title')}</legend>
    <label><input type="checkbox" checked={permissions.enabled}
      onChange={e => void api.configure({ ...permissions, enabled: e.target.checked }).then(setPermissions)} /> {t('tools.enable')}</label>
    {permissions.enabled && <>
      <label><input type="checkbox" checked={permissions.desktop}
        onChange={e => void api.configure({ ...permissions, desktop: e.target.checked }).then(setPermissions)} /> {t('tools.desktop')}</label>
      <label className="settings-field">{t('tools.request')}<input maxLength={2000} value={text} onChange={e => setText(e.target.value)} /></label>
      <button className="secondary-button" type="button" disabled={busy || !text.trim()} onClick={() => void run()}>{t('tools.propose')}</button>
      {result && <div role="status">{t(`tools.${result.outcome}`)}
        {result.lines?.map(line => <div key={line}>{line}</div>)}
        {result.image && <img className="tool-preview" alt={t('tool.capture_screen')} src={result.image} />}
      </div>}
    </>}
    {audit.length > 0 && <details><summary>{t('tools.audit')}</summary><ol>{audit.slice(-10).reverse().map((a,i) =>
      <li key={i}>{a.at} · {a.name} · {a.outcome}</li>)}</ol></details>}
  </fieldset>;
}
