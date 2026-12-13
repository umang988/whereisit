import { Capacitor } from '@capacitor/core';
import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';

/** What the keyboard check watches: the visible part of the page. */
export interface ViewportLike extends EventTarget {
  readonly width: number;
  readonly height: number;
}

/**
 * The visual viewport on Android and iOS, where the web view shrinks for the
 * on-screen keyboard. Null on the web: there a shorter window is usually just
 * a smaller window, and mobile browsers lay the page out behind the keyboard.
 */
export const KEYBOARD_VIEWPORT = new InjectionToken<ViewportLike | null>('KEYBOARD_VIEWPORT', {
  providedIn: 'root',
  factory: () => (Capacitor.isNativePlatform() ? (globalThis.visualViewport ?? null) : null),
});

/** A keyboard takes far more than this; the browser's own bars take less. */
const KEYBOARD_MIN_HEIGHT = 150;

/**
 * Whether the on-screen keyboard is open, so the tab bar can step aside and
 * leave the screen to the form (Ionic hides it only with the Capacitor
 * keyboard plugin). Open means the viewport is well below the tallest height
 * seen at the same width, so turning the phone starts afresh.
 */
@Injectable({ providedIn: 'root' })
export class KeyboardState {
  private readonly viewport = inject(KEYBOARD_VIEWPORT);
  private readonly tallest = new Map<number, number>();
  private readonly isOpen = signal(false);

  readonly open = this.isOpen.asReadonly();

  constructor() {
    const viewport = this.viewport;
    if (!viewport) return;
    const check = () => this.measure(viewport);
    viewport.addEventListener('resize', check);
    inject(DestroyRef).onDestroy(() => viewport.removeEventListener('resize', check));
    check();
  }

  private measure(viewport: ViewportLike): void {
    const width = Math.round(viewport.width);
    const tallest = Math.max(this.tallest.get(width) ?? 0, viewport.height);
    this.tallest.set(width, tallest);
    this.isOpen.set(tallest - viewport.height > KEYBOARD_MIN_HEIGHT);
  }
}
