import "./pack.css";
import { useState } from 'react';
import { useAvatarPack } from '../use-avatar-pack';
import { Character } from './Character';

export function PackCharacter({ label, speaking }: { label: string; speaking: boolean }) {
  const pack = useAvatarPack();
  const [failed, setFailed] = useState('');
  const src = speaking ? pack?.speaking ?? pack?.idle : pack?.idle;
  if (!src || src === failed) return <Character label={label} />;
  return <img className="character custom-character" src={src} alt={pack?.name ?? label} draggable={false}
    onError={() => setFailed(src)} />;
}
