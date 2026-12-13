import { inject, Injectable } from '@angular/core';
import type { MediaDto, Urgency } from '@whereisit/shared-models';
import type { SelectedArea } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';

export const ASK_DRAFT_KEY = 'wi.askDraft.v1';

/** The Ask form as typed so far, kept on the device until it is posted. */
export interface AskDraft {
  /** Sent with the post, so a retry after a lost answer can't post twice. */
  clientRef: string;
  title: string;
  body: string;
  /** Left out: follow the suggestion. Null: "Not sure". */
  categoryId?: string | null;
  /** Null: the browsing area. */
  area: SelectedArea | null;
  urgency: Urgency;
  /** Null: no budget. Otherwise as typed. */
  budget: string | null;
  /** Only a photo already uploaded; a photo still on its way is lost with the app. */
  photo: MediaDto | null;
}

/** An empty draft with a new reference. */
export function emptyDraft(): AskDraft {
  return {
    clientRef: newUuid(),
    title: '',
    body: '',
    area: null,
    urgency: 'this_week',
    budget: null,
    photo: null,
  };
}

/**
 * Keeps the Ask draft on the device (docs/design/UX.md §4: drafts survive a
 * lost connection or a closed app).
 */
@Injectable({ providedIn: 'root' })
export class AskDraftStore {
  private readonly storage = inject(KEY_VALUE_STORAGE);

  async load(): Promise<AskDraft | null> {
    try {
      const saved = await this.storage.get(ASK_DRAFT_KEY);
      const draft: unknown = saved ? JSON.parse(saved) : null;
      // Fields a later version adds start from their defaults.
      return isDraft(draft) ? { ...emptyDraft(), ...draft } : null;
    } catch {
      return null;
    }
  }

  async save(draft: AskDraft): Promise<void> {
    await this.storage.set(ASK_DRAFT_KEY, JSON.stringify(draft));
  }

  async clear(): Promise<void> {
    await this.storage.remove(ASK_DRAFT_KEY);
  }
}

function isDraft(value: unknown): value is AskDraft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft['clientRef'] === 'string' &&
    typeof draft['title'] === 'string' &&
    typeof draft['body'] === 'string' &&
    ['today', 'this_week', 'whenever'].includes(draft['urgency'] as string)
  );
}

/**
 * A random UUID (v4). `crypto.randomUUID` exists only in secure contexts, and a
 * phone on live reload over a local network address isn't one.
 */
export function newUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
