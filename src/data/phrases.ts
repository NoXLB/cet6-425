import type { PhraseItem } from '../types';
import phrasesJson from './phrases.json';

export const CATEGORIES = [
  '经济改革',
  '社会民生与科技',
  '文化与科教',
  '生态环保与地理',
  '政治与法治',
  '历史名胜与传统',
  '高频动词与句型',
  '逻辑衔接与介词',
  '四字成语与高频表达',
] as const;

export const PHRASES: PhraseItem[] = phrasesJson as PhraseItem[];
