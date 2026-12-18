import { createMMKV, type MMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

let instance: MMKV | null = null;

export function getMmkv(): MMKV {
  if (!instance) {
    instance = createMMKV({ id: 'packsync-store' });
  }
  return instance;
}

export const mmkvStateStorage: StateStorage = {
  getItem: (name: string): string | null => {
    const value = getMmkv().getString(name);
    return value ?? null;
  },
  setItem: (name: string, value: string): void => {
    getMmkv().set(name, value);
  },
  removeItem: (name: string): void => {
    getMmkv().remove(name);
  },
};
