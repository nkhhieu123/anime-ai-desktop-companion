import { useEffect, useState } from 'react';
import type { AvatarPack } from '@shared/personal';

export function useAvatarPack(): AvatarPack | null {
  const [pack, setPack] = useState<AvatarPack | null>(null);
  useEffect(() => {
    let current = true;
    const off = window.companion.personal.onAvatarChanged((value) => {
      current = false;
      setPack(value);
    });
    void window.companion.personal.avatar().then((value) => { if (current) setPack(value); }).catch(() => undefined);
    return () => { current = false; off(); };
  }, []);
  return pack;
}
