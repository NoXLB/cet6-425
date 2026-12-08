import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSpeechSupported, speakEnglish, stopSpeaking } from './speech';

describe('speech utilities', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns false and does not throw when speechSynthesis is unavailable', () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);

    expect(isSpeechSupported()).toBe(false);
    expect(speakEnglish('economic growth')).toBe(false);
    expect(() => stopSpeaking()).not.toThrow();
  });

  it('normalizes text, cancels prior speech, matches accent voice, and speaks', () => {
    const cancel = vi.fn();
    const speak = vi.fn();
    const gbVoice = { lang: 'en-GB', name: 'UK Voice' } as SpeechSynthesisVoice;
    const usVoice = { lang: 'en-US', name: 'US Voice' } as SpeechSynthesisVoice;
    const getVoices = vi.fn(() => [usVoice, gbVoice]);

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    vi.stubGlobal('window', {
      speechSynthesis: { cancel, speak, getVoices },
    });
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    expect(isSpeechSupported()).toBe(true);
    const result = speakEnglish('on the one hand...on the   other hand…', 'en-GB');

    expect(result).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);

    const spoken = speak.mock.calls[0][0] as MockUtterance;
    expect(spoken.text).toBe('on the one hand, on the other hand,');
    expect(spoken.lang).toBe('en-GB');
    expect(spoken.rate).toBe(0.92);
    expect(spoken.voice).toBe(gbVoice);
  });

  it('stops speaking by cancelling speechSynthesis when supported', () => {
    const cancel = vi.fn();
    class MockUtterance {}

    vi.stubGlobal('window', {
      speechSynthesis: { cancel, speak: vi.fn(), getVoices: vi.fn(() => []) },
    });
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);

    stopSpeaking();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
