import { TestBed } from '@angular/core/testing';
import { banerArea, MemoryStorage, mumbai, vimanNagar } from '../testing/fixtures';
import { AREA_STORAGE_KEY, AreaStore } from './area-store';
import { KEY_VALUE_STORAGE } from './key-value-storage';

function createStore(storage = new MemoryStorage()) {
  TestBed.configureTestingModule({
    providers: [{ provide: KEY_VALUE_STORAGE, useValue: storage }],
  });
  return { store: TestBed.inject(AreaStore), storage };
}

describe('AreaStore', () => {
  it('starts without an area on a fresh install', async () => {
    const { store } = createStore();
    await store.ready();
    expect(store.area()).toBeNull();
    expect(store.hasArea()).toBe(false);
  });

  it('restores the area saved on the device', async () => {
    const { store } = createStore(
      new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) }),
    );
    await store.ready();
    expect(store.area()).toEqual(banerArea);
  });

  it('saves a newly selected area', async () => {
    const { store, storage } = createStore();
    await store.ready();
    const area = { city: banerArea.city, locality: vimanNagar };
    await store.select(area);
    expect(store.area()).toEqual(area);
    expect(JSON.parse(storage.values.get(AREA_STORAGE_KEY) ?? 'null')).toEqual(area);
  });

  it.each([
    ['corrupt JSON', '{not json'],
    ['the wrong shape', JSON.stringify({ city: 'Pune' })],
    [
      'a locality from another city',
      JSON.stringify({ city: mumbai, locality: banerArea.locality }),
    ],
  ])('ignores %s', async (_case, saved) => {
    const { store } = createStore(new MemoryStorage({ [AREA_STORAGE_KEY]: saved }));
    await store.ready();
    expect(store.area()).toBeNull();
  });

  it('keeps going when the device storage fails', async () => {
    const failing = new MemoryStorage();
    failing.get = () => Promise.reject(new Error('storage unavailable'));
    const { store } = createStore(failing);
    await store.ready();
    expect(store.area()).toBeNull();
  });
});
