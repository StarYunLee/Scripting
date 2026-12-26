import { useEffect, useRef } from "scripting";

// Scope the async permission sheet to the row, profile or icon that opened it.
export function useLocalAction(key: string) {
  const target = useRef({ key, active: true, running: false, revision: 0 });
  useEffect(() => {
    const state = target.current;
    state.key = key;
    state.active = true;
    return () => {
      state.active = false;
      state.running = false;
      state.revision++;
    };
  }, [key]);
  return async (action: (current: () => boolean) => Promise<void>) => {
    const state = target.current;
    if (!state.active || state.running || state.key !== key) return;
    state.running = true;
    const revision = ++state.revision;
    const current = () => state.active && state.revision === revision;
    try {
      await action(current);
    } finally {
      if (current()) state.running = false;
    }
  };
}
