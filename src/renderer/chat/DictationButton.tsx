import { useEffect, useRef, useState } from 'react';
import { STT_SECONDS, type SttError } from '@shared/stt';
import type { Translator } from '@shared/i18n';
import { recordingToWav } from './record-audio';

interface Session {
  stream?: MediaStream;
  recorder?: MediaRecorder;
  timer?: ReturnType<typeof setTimeout>;
}

function release(session: Session): void {
  if (session.timer) clearTimeout(session.timer);
  if (session.recorder?.state === 'recording') session.recorder.stop();
  session.stream?.getTracks().forEach((track) => track.stop());
}

export function DictationButton({ t, disabled, onText }: {
  t: Translator; disabled: boolean; onText(text: string): void;
}) {
  const [phase, setPhase] = useState<'idle' | 'opening' | 'recording' | 'recognizing'>('idle');
  const [error, setError] = useState<SttError | null>(null);
  const current = useRef<Session | null>(null);
  useEffect(() => () => {
    const session = current.current;
    current.current = null;
    if (session) {
      release(session);
      window.companion.stt.cancel();
    }
  }, []);

  const end = (session: Session, problem?: SttError) => {
    if (current.current !== session) return;
    current.current = null;
    release(session);
    window.companion.stt.cancel();
    setError(problem === 'cancelled' ? null : problem ?? null);
    setPhase('idle');
  };

  const start = async () => {
    if (current.current) return;
    const session: Session = {};
    current.current = session;
    setError(null);
    setPhase('opening');
    try {
      const granted = await window.companion.stt.begin();
      if (current.current !== session) return;
      if (!granted.ok) return end(session, granted.error);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      session.stream = stream;
      if (current.current !== session) return release(session);
      const recorder = new MediaRecorder(stream);
      session.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => end(session, 'audio');
      recorder.onstop = async () => {
        if (current.current !== session) return;
        release(session);
        setPhase('recognizing');
        try {
          const wav = await recordingToWav(new Blob(chunks, { type: recorder.mimeType }));
          if (current.current !== session) return;
          const result = await window.companion.stt.transcribe(wav);
          if (current.current !== session) return;
          if (result.ok) onText(result.text);
          end(session, result.ok ? undefined : result.error);
        } catch {
          end(session, 'audio');
        }
      };
      recorder.start();
      setPhase('recording');
      session.timer = setTimeout(() => release(session), STT_SECONDS * 1000);
    } catch (reason) {
      end(session, reason instanceof DOMException && reason.name === 'NotAllowedError' ? 'permission' : 'audio');
    }
  };

  const click = () => {
    if (!current.current) void start();
    else if (phase === 'recording') release(current.current);
    else end(current.current);
  };
  return (
    <div className="dictation" data-phase={phase}>
      <button type="button" className="secondary-button" disabled={disabled && phase === 'idle'} onClick={click}>
        {t(`stt.button.${phase}`)}
      </button>
      {phase === 'recording' &&
        <button type="button" className="secondary-button" onClick={() => current.current && end(current.current)}>
          {t('stt.discard')}
        </button>}
      {error && <p role="alert" className="field-error">{t(`stt.error.${error}`)}</p>}
    </div>
  );
}
