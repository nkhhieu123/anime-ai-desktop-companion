import { ipcRenderer } from 'electron';
import { PACK_CHANGED, PERSONAL_IPC as C, type AvatarPack, type PersonalApi } from '@shared/personal';

export const personalApi: PersonalApi = {
  memory: () => ipcRenderer.invoke(C.memoryRead),
  changeMemory: (change) => ipcRenderer.invoke(C.memoryChange, change),
  exportMemory: () => ipcRenderer.invoke(C.memoryExport),
  startup: () => ipcRenderer.invoke(C.startupRead),
  setStartup: (enabled) => ipcRenderer.invoke(C.startupChange, enabled),
  avatar: () => ipcRenderer.invoke(C.packRead),
  pickAvatar: () => ipcRenderer.invoke(C.packPick),
  resetAvatar: () => ipcRenderer.invoke(C.packReset),
  onAvatarChanged: (listener) => {
    const wrapped = (_event: unknown, pack: AvatarPack | null) => listener(pack);
    ipcRenderer.on(PACK_CHANGED, wrapped);
    return () => ipcRenderer.removeListener(PACK_CHANGED, wrapped);
  },
};
