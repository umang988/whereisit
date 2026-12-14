import { inject, Injectable } from '@angular/core';
import {
  type Affiliation,
  AFFILIATIONS,
  KNOWLEDGE_SOURCES,
  type KnowledgeSource,
} from '@whereisit/shared-models';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { newUuid } from '../ask/ask-draft';

export const SUGGEST_DRAFTS_KEY = 'wi.suggestDrafts.v1';

/** Drafts kept at most; the oldest go first. */
const MAX_DRAFTS = 10;

/** The place chosen for a suggestion, as the form shows it. */
export interface ChosenPlace {
  id: string;
  name: string;
  categoryName: string;
  localityName: string;
  confirmationsCount: number;
}

/** A suggestion as typed so far, kept on the device until it is posted (docs/design/UX.md §4). */
export interface SuggestDraft {
  requestId: string;
  /** Sent with the post, so a retry after a lost answer can't post twice. */
  clientRef: string;
  place: ChosenPlace | null;
  body: string;
  knowledgeSource: KnowledgeSource | null;
  affiliation: Affiliation | null;
  savedAt: number;
}

export function emptySuggestDraft(requestId: string): SuggestDraft {
  return {
    requestId,
    clientRef: newUuid(),
    place: null,
    body: '',
    knowledgeSource: null,
    affiliation: null,
    savedAt: Date.now(),
  };
}

/** Drafts by request, so starting a suggestion on another request keeps this one. */
@Injectable({ providedIn: 'root' })
export class SuggestDraftStore {
  private readonly storage = inject(KEY_VALUE_STORAGE);

  async load(requestId: string): Promise<SuggestDraft | null> {
    const draft = (await this.all())[requestId];
    return draft ? { ...emptySuggestDraft(requestId), ...draft } : null;
  }

  async save(draft: SuggestDraft): Promise<void> {
    const drafts = await this.all();
    drafts[draft.requestId] = { ...draft, savedAt: Date.now() };
    const kept = Object.values(drafts)
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(0, MAX_DRAFTS);
    await this.write(kept);
  }

  async clear(requestId: string): Promise<void> {
    const drafts = await this.all();
    if (!(requestId in drafts)) return;
    delete drafts[requestId];
    await this.write(Object.values(drafts));
  }

  private async all(): Promise<Record<string, SuggestDraft>> {
    try {
      const saved = await this.storage.get(SUGGEST_DRAFTS_KEY);
      const parsed: unknown = saved ? JSON.parse(saved) : {};
      if (typeof parsed !== 'object' || parsed === null) return {};
      return Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).filter(([, draft]) => isDraft(draft)),
      ) as Record<string, SuggestDraft>;
    } catch {
      return {};
    }
  }

  private async write(drafts: SuggestDraft[]): Promise<void> {
    if (drafts.length === 0) await this.storage.remove(SUGGEST_DRAFTS_KEY);
    else {
      const byRequest = Object.fromEntries(drafts.map((draft) => [draft.requestId, draft]));
      await this.storage.set(SUGGEST_DRAFTS_KEY, JSON.stringify(byRequest));
    }
  }
}

function isDraft(value: unknown): value is SuggestDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft['requestId'] === 'string' &&
    typeof draft['clientRef'] === 'string' &&
    typeof draft['body'] === 'string' &&
    typeof draft['savedAt'] === 'number' &&
    (draft['place'] === null || isChosenPlace(draft['place'])) &&
    (draft['knowledgeSource'] === null ||
      KNOWLEDGE_SOURCES.includes(draft['knowledgeSource'] as KnowledgeSource)) &&
    (draft['affiliation'] === null || AFFILIATIONS.includes(draft['affiliation'] as Affiliation))
  );
}

function isChosenPlace(value: unknown): value is ChosenPlace {
  if (typeof value !== 'object' || value === null) return false;
  const place = value as Record<string, unknown>;
  return (
    ['id', 'name', 'categoryName', 'localityName'].every((key) => typeof place[key] === 'string') &&
    typeof place['confirmationsCount'] === 'number'
  );
}
