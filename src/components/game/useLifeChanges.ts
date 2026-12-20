import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';

const DISPLAY_MS = 2000;

interface Change {
  start: number;
  life: number;
  expires: number;
}

// This is local tap feedback. Don't replay old changes when a saved game is reopened.
export function useLifeChanges(gameId: string) {
  const [changes, setChanges] = useState<Record<string, Change>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const active = timers.current;
    return () => {
      active.forEach(clearTimeout);
      active.clear();
    };
  }, []);

  function clear(id?: string) {
    if (id === undefined) {
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      setChanges({});
      return;
    }
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setChanges((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  function adjust(id: string, amount: number) {
    const readLife = () => useAppStore.getState().games.find((game) => game.id === gameId)?.tracker.players[id]?.life;
    const before = readLife();
    useAppStore.getState().adjustLife(gameId, id, amount);
    const life = readLife();
    if (before === undefined || life === undefined || life === before) return;
    const now = Date.now();
    setChanges((current) => {
      const last = current[id];
      const start = last && last.expires > now && last.life === before ? last.start : before;
      return { ...current, [id]: { start, life, expires: now + DISPLAY_MS } };
    });
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => clear(id), DISPLAY_MS));
  }

  function delta(id: string, life: number) {
    const change = changes[id];
    return change?.life === life ? life - change.start : 0;
  }

  return { adjust, delta, clear };
}
