import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

export type RunMapDisplay = 'map' | 'detailed' | 'route';

const STORAGE_KEY = 'runary.run-map-display.v1';
const DEFAULT_DISPLAY = 'map';
const listeners = new Set<() => void>();
let display: RunMapDisplay | null = null;
let loading: Promise<void> | undefined;
let pendingWrite = Promise.resolve();

function getSnapshot() {
  return display;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function update(next: RunMapDisplay) {
  if (display === next) return;
  display = next;
  listeners.forEach(listener => listener());
}

function load() {
  loading ??= AsyncStorage.getItem(STORAGE_KEY).catch(() => null).then(saved => {
    if (display !== null) return;
    update(saved === 'detailed' || saved === 'route' ? saved : DEFAULT_DISPLAY);
  });
  return loading;
}

function select(next: RunMapDisplay) {
  update(next);
  pendingWrite = pendingWrite.then(() => AsyncStorage.setItem(STORAGE_KEY, next)).catch(() => {});
  return pendingWrite;
}

export const runMapDisplayStore = { getSnapshot, subscribe, load, select };

export function useRunMapDisplay() {
  const selected = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => { void load(); }, []);
  return selected;
}
