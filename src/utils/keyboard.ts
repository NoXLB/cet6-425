const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']);

export interface KeyLikeEvent {
  key: string;
  defaultPrevented?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

export interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
}

/**
 * Detect whether a keyboard event belongs to an active IME composition session
 * (where Enter typically confirms candidate text rather than submitting).
 */
export function isComposingKeyEvent(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return Boolean(e.isComposing) || e.keyCode === 229;
}

/**
 * Detect whether focus is currently on an interactive element that handles its own keys.
 */
export function isInteractiveElement(el: ElementLike | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag ? INTERACTIVE_TAGS.has(tag) : false;
}

/**
 * Guard the window-level Enter shortcut in the revealed feedback phase so it never
 * fires on the same Enter event that just submitted the answer, held-key repeats,
 * IME confirmations, modified keystrokes, or interactive controls/modals.
 */
export function shouldAdvanceOnGlobalEnter<T extends KeyLikeEvent>(
  e: T,
  options: {
    lastSubmitEvent: T | null;
    activeElement: ElementLike | null | undefined;
  },
): boolean {
  if (e.key !== 'Enter') return false;
  if (options.lastSubmitEvent !== null && e === options.lastSubmitEvent) return false;
  if (e.defaultPrevented) return false;
  if (e.repeat) return false;
  if (isComposingKeyEvent(e)) return false;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  if (isInteractiveElement(options.activeElement)) return false;
  return true;
}
