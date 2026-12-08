import { describe, expect, it } from 'vitest';
import {
  isComposingKeyEvent,
  isInteractiveElement,
  shouldAdvanceOnGlobalEnter,
  type KeyLikeEvent,
} from './keyboard';

describe('isComposingKeyEvent', () => {
  it('detects active IME composition via isComposing or keyCode 229', () => {
    expect(isComposingKeyEvent({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isComposingKeyEvent({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isComposingKeyEvent({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(isComposingKeyEvent({})).toBe(false);
  });
});

describe('isInteractiveElement', () => {
  it('returns true for interactive form/action elements and contentEditable', () => {
    expect(isInteractiveElement({ tagName: 'INPUT' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'input' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'SELECT' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'BUTTON' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'A' })).toBe(true);
    expect(isInteractiveElement({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });

  it('returns false for non-interactive elements and null/undefined', () => {
    expect(isInteractiveElement({ tagName: 'BODY' })).toBe(false);
    expect(isInteractiveElement({ tagName: 'DIV' })).toBe(false);
    expect(isInteractiveElement(null)).toBe(false);
    expect(isInteractiveElement(undefined)).toBe(false);
  });
});

describe('shouldAdvanceOnGlobalEnter', () => {
  const baseEvent: KeyLikeEvent = {
    key: 'Enter',
    defaultPrevented: false,
    repeat: false,
    isComposing: false,
    keyCode: 13,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
  };

  it('returns true for a fresh plain Enter when focus is on body or null', () => {
    expect(
      shouldAdvanceOnGlobalEnter(baseEvent, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(true);
    expect(
      shouldAdvanceOnGlobalEnter(baseEvent, {
        lastSubmitEvent: { ...baseEvent },
        activeElement: null,
      }),
    ).toBe(true);
  });

  it('returns false when event is the exact same instance as lastSubmitEvent', () => {
    expect(
      shouldAdvanceOnGlobalEnter(baseEvent, {
        lastSubmitEvent: baseEvent,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
  });

  it('returns false for non-Enter, defaultPrevented, repeat, IME, or modifier keys', () => {
    expect(
      shouldAdvanceOnGlobalEnter({ ...baseEvent, key: 'Escape' }, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
    expect(
      shouldAdvanceOnGlobalEnter({ ...baseEvent, defaultPrevented: true }, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
    expect(
      shouldAdvanceOnGlobalEnter({ ...baseEvent, repeat: true }, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
    expect(
      shouldAdvanceOnGlobalEnter({ ...baseEvent, isComposing: true }, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
    expect(
      shouldAdvanceOnGlobalEnter({ ...baseEvent, keyCode: 229 }, {
        lastSubmitEvent: null,
        activeElement: { tagName: 'BODY' },
      }),
    ).toBe(false);
    for (const mod of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      expect(
        shouldAdvanceOnGlobalEnter({ ...baseEvent, [mod]: true }, {
          lastSubmitEvent: null,
          activeElement: { tagName: 'BODY' },
        }),
      ).toBe(false);
    }
  });

  it('returns false when an interactive element holds focus', () => {
    for (const tagName of ['INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'A']) {
      expect(
        shouldAdvanceOnGlobalEnter(baseEvent, {
          lastSubmitEvent: null,
          activeElement: { tagName },
        }),
      ).toBe(false);
    }
  });
});
