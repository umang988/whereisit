import { TestBed } from '@angular/core/testing';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { banerArea, MemoryStorage } from '../testing/fixtures';
import { ASK_DRAFT_KEY, type AskDraft, AskDraftStore, emptyDraft, newUuid } from './ask-draft';

function setUp(initial: Record<string, string> = {}) {
  const storage = new MemoryStorage(initial);
  TestBed.configureTestingModule({ providers: [{ provide: KEY_VALUE_STORAGE, useValue: storage }] });
  return { store: TestBed.inject(AskDraftStore), storage };
}

const draft: AskDraft = {
  clientRef: '0193a000-0000-7000-8000-0000000000d1',
  title: 'Tailor who can alter a blazer',
  body: '',
  categoryId: null,
  area: banerArea,
  urgency: 'today',
  budget: '500',
  photo: null,
};

describe('AskDraftStore', () => {
  it('keeps a draft on the device until it is cleared', async () => {
    const { store, storage } = setUp();
    await expect(store.load()).resolves.toBeNull();
    await store.save(draft);
    await expect(store.load()).resolves.toEqual(draft);
    await store.clear();
    expect(storage.values.has(ASK_DRAFT_KEY)).toBe(false);
  });

  it('ignores a saved draft it cannot read', async () => {
    await expect(setUp({ [ASK_DRAFT_KEY]: '{not json' }).store.load()).resolves.toBeNull();
    TestBed.resetTestingModule();
    const wrong = JSON.stringify({ ...draft, urgency: 'yesterday' });
    await expect(setUp({ [ASK_DRAFT_KEY]: wrong }).store.load()).resolves.toBeNull();
  });

  it('fills fields an older draft lacks with their defaults', async () => {
    const { clientRef, title, body, urgency } = draft;
    const old = JSON.stringify({ clientRef, title, body, urgency });
    await expect(setUp({ [ASK_DRAFT_KEY]: old }).store.load()).resolves.toEqual({
      clientRef,
      title,
      body,
      urgency,
      area: null,
      budget: null,
      photo: null,
    });
  });
});

describe('emptyDraft and newUuid', () => {
  it('starts each draft with a new reference', () => {
    expect(emptyDraft().clientRef).not.toBe(emptyDraft().clientRef);
    expect(emptyDraft()).toMatchObject({ title: '', urgency: 'this_week', photo: null });
  });

  it('makes a version 4 UUID without crypto.randomUUID', () => {
    const randomUUID = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(newUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: randomUUID, configurable: true });
    }
  });
});
