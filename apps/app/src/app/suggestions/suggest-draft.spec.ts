import { TestBed } from '@angular/core/testing';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { MemoryStorage } from '../testing/fixtures';
import { emptySuggestDraft, SUGGEST_DRAFTS_KEY, type SuggestDraft, SuggestDraftStore } from './suggest-draft';

function setUp(initial: Record<string, string> = {}) {
  const storage = new MemoryStorage(initial);
  TestBed.configureTestingModule({ providers: [{ provide: KEY_VALUE_STORAGE, useValue: storage }] });
  return { store: TestBed.inject(SuggestDraftStore), storage };
}

function requestId(n: number): string {
  return `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
}

function draftFor(n: number, overrides: Partial<SuggestDraft> = {}): SuggestDraft {
  return {
    requestId: requestId(n),
    clientRef: '0193a000-0000-7000-8000-0000000000e9',
    place: {
      id: '0193a000-0000-7000-8000-0000000000b1',
      name: 'Lakshmi Tailors',
      categoryName: 'Tailoring and alterations',
      localityName: 'Baner',
      confirmationsCount: 0,
    },
    body: 'Mr Rao does blazers well.',
    knowledgeSource: 'regular',
    affiliation: 'none',
    savedAt: 0,
    ...overrides,
  };
}

describe('SuggestDraftStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps a draft for each request until it is cleared', async () => {
    const { store, storage } = setUp();
    await expect(store.load(requestId(1))).resolves.toBeNull();
    await store.save(draftFor(1));
    await store.save(draftFor(2, { place: null, affiliation: null }));
    await expect(store.load(requestId(1))).resolves.toMatchObject({ body: 'Mr Rao does blazers well.' });
    await expect(store.load(requestId(2))).resolves.toMatchObject({ place: null });
    await store.clear(requestId(1));
    await expect(store.load(requestId(1))).resolves.toBeNull();
    await store.clear(requestId(2));
    expect(storage.values.has(SUGGEST_DRAFTS_KEY)).toBe(false);
  });

  it('keeps only the newest ten', async () => {
    const { store } = setUp();
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now++);
    for (let n = 1; n <= 11; n++) await store.save(draftFor(n));
    await expect(store.load(requestId(1))).resolves.toBeNull();
    await expect(store.load(requestId(2))).resolves.not.toBeNull();
    await expect(store.load(requestId(11))).resolves.not.toBeNull();
  });

  it('ignores saved drafts it cannot read', async () => {
    await expect(setUp({ [SUGGEST_DRAFTS_KEY]: '{not json' }).store.load(requestId(1))).resolves.toBeNull();
    TestBed.resetTestingModule();
    const saved = JSON.stringify({
      [requestId(1)]: draftFor(1, { knowledgeSource: 'psychic' as never }),
      [requestId(2)]: draftFor(2, { place: { id: 'x' } as never }),
      [requestId(3)]: draftFor(3),
    });
    const { store } = setUp({ [SUGGEST_DRAFTS_KEY]: saved });
    await expect(store.load(requestId(1))).resolves.toBeNull();
    await expect(store.load(requestId(2))).resolves.toBeNull();
    await expect(store.load(requestId(3))).resolves.not.toBeNull();
  });

  it('starts each draft with a new reference', () => {
    expect(emptySuggestDraft(requestId(1)).clientRef).not.toBe(emptySuggestDraft(requestId(1)).clientRef);
    expect(emptySuggestDraft(requestId(1))).toMatchObject({ place: null, knowledgeSource: null });
  });
});
