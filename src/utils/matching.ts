import type { WordComparisonResult, WordDiffToken } from '../types';

/**
 * Normalize user input or expected answer for tolerant phrase comparison:
 * - Trim leading/trailing whitespace and lowercase
 * - Normalize curly quotes to ASCII apostrophes
 * - Replace ellipses (... or …) with spaces so omitted/typed ellipses both pass
 * - Normalize spaces around hyphens
 * - Collapse consecutive whitespace into a single space
 */
export function normalizeForComparison(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\.{2,}|…/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compare user input against expected phrase using normalized matching.
 */
export function isAnswerCorrect(userInput: string, expected: string): boolean {
  const normalizedInput = normalizeForComparison(userInput);
  const normalizedExpected = normalizeForComparison(expected);
  if (!normalizedInput) return false;
  return normalizedInput === normalizedExpected;
}

/**
 * Generate a letter-masked hint preserving spaces, hyphens, apostrophes, and ellipses.
 * - Level 1: reveal the first letter of every alphabetic word
 * - Level 2: reveal the first 2 letters for words with length >= 4 (1 letter for shorter words)
 */
export function generateHint(expected: string, level: 1 | 2 = 1): string {
  return expected.replace(/[A-Za-z]+/g, (word) => {
    const revealCount = level === 2 && word.length >= 4 ? 2 : 1;
    if (word.length <= revealCount) return word;
    return word.slice(0, revealCount) + '_'.repeat(word.length - revealCount);
  });
}

function tokenizeDisplayWords(input: string): string[] {
  return input
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/\.{2,}|…/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/**
 * Compare user input and expected answer word-by-word using LCS alignment,
 * returning separate annotated token arrays for both rows plus summary counts.
 */
export function comparePhraseWords(userInput: string, expected: string): WordComparisonResult {
  const userDisplay = tokenizeDisplayWords(userInput);
  const expectedDisplay = tokenizeDisplayWords(expected);
  const userNorm = userDisplay.map((w) => w.toLowerCase());
  const expectedNorm = expectedDisplay.map((w) => w.toLowerCase());

  const m = userNorm.length;
  const n = expectedNorm.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (userNorm[i] === expectedNorm[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const anchors: Array<{ ui: number; ej: number }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (userNorm[i] === expectedNorm[j]) {
      anchors.push({ ui: i, ej: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const userTokens: WordComparisonResult['userTokens'] = [];
  const expectedTokens: WordComparisonResult['expectedTokens'] = [];
  let correctCount = 0;
  let wrongCount = 0;
  let missingCount = 0;
  let extraCount = 0;

  let prevU = 0;
  let prevE = 0;

  const pushGap = (uEnd: number, eEnd: number) => {
    const uCount = uEnd - prevU;
    const eCount = eEnd - prevE;
    const paired = Math.min(uCount, eCount);

    for (let k = 0; k < paired; k++) {
      userTokens.push({ text: userDisplay[prevU + k], status: 'wrong' });
      expectedTokens.push({ text: expectedDisplay[prevE + k], status: 'wrong' });
      wrongCount++;
    }
    for (let k = paired; k < uCount; k++) {
      userTokens.push({ text: userDisplay[prevU + k], status: 'extra' });
      extraCount++;
    }
    for (let k = paired; k < eCount; k++) {
      expectedTokens.push({ text: expectedDisplay[prevE + k], status: 'missing' });
      missingCount++;
    }
  };

  for (const anchor of anchors) {
    pushGap(anchor.ui, anchor.ej);
    userTokens.push({ text: userDisplay[anchor.ui], status: 'correct' });
    expectedTokens.push({ text: expectedDisplay[anchor.ej], status: 'correct' });
    correctCount++;
    prevU = anchor.ui + 1;
    prevE = anchor.ej + 1;
  }

  pushGap(m, n);

  return {
    userTokens,
    expectedTokens,
    correctCount,
    wrongCount,
    missingCount,
    extraCount,
  };
}

/**
 * Compute word-level diff between user input and expected answer using LCS alignment.
 * Emits:
 * - 'match': word matches expected
 * - 'wrong': user word substituted at an unmatched position
 * - 'extra': extra word in user input
 * - 'missing': expected word missing from user input
 */
export function computeWordDiff(userInput: string, expected: string): WordDiffToken[] {
  const userWords = normalizeForComparison(userInput).split(' ').filter(Boolean);
  const expectedWords = normalizeForComparison(expected).split(' ').filter(Boolean);

  const m = userWords.length;
  const n = expectedWords.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (userWords[i] === expectedWords[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  // Collect LCS anchor indices
  const anchors: Array<{ ui: number; ej: number }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (userWords[i] === expectedWords[j]) {
      anchors.push({ ui: i, ej: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const tokens: WordDiffToken[] = [];
  let prevU = 0;
  let prevE = 0;

  const pushGap = (uEnd: number, eEnd: number) => {
    const uSlice = userWords.slice(prevU, uEnd);
    const eSlice = expectedWords.slice(prevE, eEnd);
    const paired = Math.min(uSlice.length, eSlice.length);

    for (let k = 0; k < paired; k++) {
      tokens.push({ text: uSlice[k], type: 'wrong' });
      tokens.push({ text: eSlice[k], type: 'missing' });
    }
    for (let k = paired; k < uSlice.length; k++) {
      tokens.push({ text: uSlice[k], type: 'extra' });
    }
    for (let k = paired; k < eSlice.length; k++) {
      tokens.push({ text: eSlice[k], type: 'missing' });
    }
  };

  for (const anchor of anchors) {
    pushGap(anchor.ui, anchor.ej);
    tokens.push({ text: expectedWords[anchor.ej], type: 'match' });
    prevU = anchor.ui + 1;
    prevE = anchor.ej + 1;
  }

  pushGap(m, n);
  return tokens;
}
