import { TestBed } from '@angular/core/testing';
import { KEYBOARD_VIEWPORT, KeyboardState, type ViewportLike } from './keyboard-state';

/** A viewport the test resizes, as the keyboard and turning the phone do. */
class FakeViewport extends EventTarget implements ViewportLike {
  constructor(
    public width: number,
    public height: number,
  ) {
    super();
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.dispatchEvent(new Event('resize'));
  }
}

function setUp(viewport: FakeViewport | null) {
  TestBed.configureTestingModule({ providers: [{ provide: KEYBOARD_VIEWPORT, useValue: viewport }] });
  return TestBed.inject(KeyboardState);
}

describe('KeyboardState', () => {
  it('is open while the viewport is a keyboard shorter than its tallest', () => {
    const viewport = new FakeViewport(412, 892);
    const keyboard = setUp(viewport);
    expect(keyboard.open()).toBe(false);

    viewport.resize(412, 540);
    expect(keyboard.open()).toBe(true);
    viewport.resize(412, 520); // suggestions bar shown on top of the keys
    expect(keyboard.open()).toBe(true);
    viewport.resize(412, 892);
    expect(keyboard.open()).toBe(false);
  });

  it('ignores small changes such as a browser bar', () => {
    const viewport = new FakeViewport(412, 892);
    const keyboard = setUp(viewport);
    viewport.resize(412, 820);
    expect(keyboard.open()).toBe(false);
  });

  it('starts afresh when the phone is turned', () => {
    const viewport = new FakeViewport(412, 892);
    const keyboard = setUp(viewport);
    viewport.resize(892, 380); // landscape: much shorter, but no keyboard
    expect(keyboard.open()).toBe(false);
    viewport.resize(892, 150);
    expect(keyboard.open()).toBe(true);
  });

  it('stays closed on the web, where it has no viewport to watch', () => {
    expect(setUp(null).open()).toBe(false);
  });
});
