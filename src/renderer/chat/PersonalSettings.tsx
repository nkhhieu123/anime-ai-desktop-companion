import "./personal.css";
import { useEffect, useState } from 'react';
import type { Translator } from '@shared/i18n';
import { MAX_NOTES, MAX_NOTE_LENGTH, type FileResult, type MemoryAction, type MemoryState, type StartupState } from '@shared/personal';
import { useAvatarPack } from '../use-avatar-pack';

export function PersonalSettings({ t }: { t: Translator }) {
  const [memory, setMemory] = useState<MemoryState | null>(null);
  const [startup, setStartup] = useState<StartupState | null>(null);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [exported, setExported] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const pack = useAvatarPack();
  const api = window.companion.personal;

  useEffect(() => {
    let active = true;
    void Promise.all([api.memory(), api.startup()]).then(([m, s]) => {
      if (active) { setMemory(m); setStartup(s); setError(!m || !s); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [api]);

  async function run(action: () => Promise<boolean>) {
    setBusy(true);
    setError(false);
    setExported(false);
    try { setError(!await action()); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  function change(action: MemoryAction) {
    void run(async () => {
      const result = await api.changeMemory(action);
      if (!result) return false;
      setMemory(result);
      setEditing('');
      setText('');
      setConfirmClear(false);
      return true;
    });
  }
  const pick = (method: () => Promise<FileResult>, exporting = false) => void run(async () => {
    const outcome = await method();
    if (outcome === 'done' && exporting) setExported(true);
    return outcome !== 'failed';
  });

  return <fieldset className="desktop-settings" disabled={busy}>
    <legend>{t('personal.title')}</legend>
    <div className="settings-field">
      <label className="checkbox-label"><input id="startup-enabled" type="checkbox" disabled={!startup?.supported}
        checked={startup?.enabled ?? false} onChange={(e) => {
          const value = e.target.checked;
          void run(async () => {
            const result = await api.setStartup(value);
            if (result) setStartup(result);
            return !!result;
          });
        }} />{t('personal.startup')}</label>
    </div>
    <div className="settings-field">
      <span>{t('personal.avatar', { name: pack?.name ?? t('personal.defaultAvatar') })}</span>
      <div className="personal-actions">
        <button className="secondary-button" type="button" onClick={() => pick(api.pickAvatar)}>{t('personal.pick')}</button>
        {pack && <button className="secondary-button" type="button" onClick={() => void run(api.resetAvatar)}>{t('personal.reset')}</button>}
      </div>
    </div>
    {memory && <div className="settings-field">
      <label className="checkbox-label"><input id="memory-enabled" type="checkbox" checked={memory.enabled}
        onChange={(e) => change({ action: 'enable', value: e.target.checked })} />{t('memory.enable')}</label>
      <p className="field-hint">{t('memory.hint')}</p>
      {memory.enabled && <label className="checkbox-label"><input id="memory-context" type="checkbox" checked={memory.useInChat}
        onChange={(e) => change({ action: 'useInChat', value: e.target.checked })} />{t('memory.context')}</label>}
      {memory.notes.length > 0 && <ul className="memory-notes">{memory.notes.map((note) => <li key={note.id}>
        <span>{note.text}</span>
        <div className="personal-actions">
          {memory.enabled && <button className="secondary-button" type="button"
            onClick={() => { setEditing(note.id); setText(note.text); }}>{t('memory.edit')}</button>}
          <button className="secondary-button" type="button" onClick={() => change({ action: 'remove', id: note.id })}>{t('memory.remove')}</button>
        </div>
      </li>)}</ul>}
      {memory.enabled && <div className="settings-field">
        <label htmlFor="memory-note">{editing ? t('memory.edit') : t('memory.new')}</label>
        <textarea id="memory-note" maxLength={MAX_NOTE_LENGTH} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="personal-actions">
          <button className="secondary-button" type="button" disabled={!text.trim() || (!editing && memory.notes.length >= MAX_NOTES)}
            onClick={() => change(editing ? { action: 'edit', id: editing, text } : { action: 'add', text })}>{t('memory.save')}</button>
          {editing && <button className="secondary-button" type="button" onClick={() => { setText(''); setEditing(''); }}>{t('memory.cancel')}</button>}
        </div>
      </div>}
      {memory.notes.length > 0 && <div className="personal-actions">
        <button className="secondary-button" type="button" onClick={() => pick(api.exportMemory, true)}>{t('memory.export')}</button>
        <button className="secondary-button" type="button" onBlur={() => setConfirmClear(false)}
          onClick={() => confirmClear ? change({ action: 'clear' }) : setConfirmClear(true)}>{t(confirmClear ? 'memory.confirm' : 'memory.clear')}</button>
      </div>}
    </div>}
    {exported && <p role="status" className="field-ok">{t('memory.exported')}</p>}
    {error && <p role="alert" className="field-error">{t('personal.failed')}</p>}
  </fieldset>;
}
