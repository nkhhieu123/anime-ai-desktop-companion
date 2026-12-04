import { useEffect, useState } from 'react';
import { TTS_IDLE } from '@shared/tts';

export function useSpeechStatus() {
  const [status, setStatus] = useState(TTS_IDLE);
  useEffect(() => {
    let first = true;
    const off = window.companion.tts.onStatus(value => { first = false; setStatus(value); });
    void window.companion.tts.getStatus().then(value => { if (first) setStatus(value); });
    return () => { first = false; off(); };
  }, []);
  return status;
}

export function useSpeaking() {
  return useSpeechStatus().phase !== 'idle';
}
