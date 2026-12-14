import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const read = jest.mocked(AsyncStorage.getItem);
const write = jest.mocked(AsyncStorage.setItem);

function freshStore() {
  let store!: typeof import('./run-map-display-store').runMapDisplayStore;
  jest.isolateModules(() => {
    store = (jest.requireActual('./run-map-display-store') as typeof import('./run-map-display-store')).runMapDisplayStore;
  });
  return store;
}

beforeEach(() => {
  jest.clearAllMocks();
  read.mockResolvedValue(null);
  write.mockResolvedValue();
});

test('defaults to the Apple map and restores a saved selection before showing a map', async () => {
  const store = freshStore();
  expect(store.getSnapshot()).toBeNull();
  await Promise.all([store.load(), store.load()]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot()).toBe('map');

  read.mockResolvedValueOnce('route');
  const reopened = freshStore();
  await reopened.load();
  expect(reopened.getSnapshot()).toBe('route');
});

test('a pending read cannot overwrite a new choice and fast selections are written in order', async () => {
  let restore!: (saved: string) => void;
  read.mockReturnValueOnce(new Promise(resolve => { restore = resolve; }));
  write.mockRejectedValueOnce(new Error('storage unavailable'));
  const store = freshStore();
  const listener = jest.fn();
  const unsubscribe = store.subscribe(listener);
  const loading = store.load();
  const first = store.select('detailed');
  const second = store.select('map');
  expect(store.getSnapshot()).toBe('map');
  expect(listener).toHaveBeenCalledTimes(2);

  restore('route');
  await Promise.all([loading, first, second]);
  expect(store.getSnapshot()).toBe('map');
  expect(write.mock.calls.map(([, value]) => value)).toEqual(['detailed', 'map']);
  unsubscribe();
});
