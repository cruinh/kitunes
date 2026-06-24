import { useServerStore } from '../store/serverStore';

type ServerGuard = {
  configured: boolean;
};

export function useServerGuard(): ServerGuard {
  const url = useServerStore((s) => s.url);
  return { configured: url.trim().length > 0 };
}
