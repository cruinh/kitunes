import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

type ServerStore = {
  url: string;
  setUrl: (url: string) => void;
};

export const useServerStore = create<ServerStore>()(
  persist(
    (set) => ({
      url: '',
      setUrl: (url) => set({ url }),
    }),
    {
      name: 'server-store',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

export function useServerStoreHydrated(): boolean {
  const [hydrated, setHydrated] = useState(
    useServerStore.persist.hasHydrated()
  );
  useEffect(() => {
    if (hydrated) return;
    const unsub = useServerStore.persist.onHydrate(() => {});
    const unfinish = useServerStore.persist.onFinishHydration(() => setHydrated(true));
    return () => { unsub(); unfinish(); };
  }, [hydrated]);
  return hydrated;
}
