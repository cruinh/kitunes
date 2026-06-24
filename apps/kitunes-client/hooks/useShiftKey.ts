import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export function useShiftKey() {
  const shiftHeld = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const dn = (e: KeyboardEvent) => { if (e.key === 'Shift') shiftHeld.current = true; };
    const up = (e: KeyboardEvent) => { if (e.key === 'Shift') shiftHeld.current = false; };
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
    };
  }, []);

  return shiftHeld;
}
