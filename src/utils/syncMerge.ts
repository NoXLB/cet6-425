import type {
  PhraseEditOverride,
  PhraseItem,
  ProgressMap,
  SyncSnapshotV2,
  WordProgress,
} from '../types';
import { makeDedupeKey } from './vocab';

function nextFreeId(usedIds: Set<number>): number {
  let candidate = 1;
  while (usedIds.has(candidate)) {
    candidate += 1;
  }
  return candidate;
}

function mergeWordProgress(a: WordProgress, b: WordProgress): WordProgress {
  const tsA = a.lastPracticedAt ?? 0;
  const tsB = b.lastPracticedAt ?? 0;
  const winner = tsA > tsB ? a : tsB > tsA ? b : a.attempts >= b.attempts ? a : b;

  const passCount = Math.max(a.passCount, b.passCount);
  const failCount = Math.max(a.failCount, b.failCount);
  const hintCount = Math.max(a.hintCount, b.hintCount);
  const attempts = Math.max(a.attempts, b.attempts, passCount + failCount);
  const maxTs = Math.max(tsA, tsB);

  const merged: WordProgress = {
    status: winner.status,
    attempts,
    passCount,
    failCount,
    hintCount,
  };
  if (maxTs > 0) {
    merged.lastPracticedAt = maxTs;
  }
  return merged;
}

function remapProgress(progress: ProgressMap, idMap: Map<number, number>): ProgressMap {
  const result: ProgressMap = {};
  for (const [rawKey, value] of Object.entries(progress)) {
    const originalId = Number(rawKey);
    if (!Number.isInteger(originalId) || originalId < 1) continue;
    const targetId = idMap.get(originalId) ?? originalId;
    const existing = result[targetId];
    result[targetId] = existing ? mergeWordProgress(existing, value) : { ...value };
  }
  return result;
}

function areWordProgressEqual(a: WordProgress, b: WordProgress): boolean {
  return (
    a.status === b.status &&
    a.attempts === b.attempts &&
    a.passCount === b.passCount &&
    a.failCount === b.failCount &&
    a.hintCount === b.hintCount &&
    (a.lastPracticedAt ?? undefined) === (b.lastPracticedAt ?? undefined)
  );
}

function areProgressMapsEqual(a: ProgressMap, b: ProgressMap): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    const id = Number(key);
    const valA = a[id];
    const valB = b[id];
    if (!valA || !valB || !areWordProgressEqual(valA, valB)) {
      return false;
    }
  }
  return true;
}

function mergeEditOverride(a: PhraseEditOverride, b: PhraseEditOverride): PhraseEditOverride {
  if (b.updatedAt > a.updatedAt) {
    return { ...b };
  }
  return { ...a };
}

function remapEdited(
  edited: Record<number, PhraseEditOverride> | undefined,
  idMap: Map<number, number>,
): Record<number, PhraseEditOverride> {
  const result: Record<number, PhraseEditOverride> = {};
  if (!edited) return result;
  for (const [rawKey, value] of Object.entries(edited)) {
    const originalId = Number(rawKey);
    if (!Number.isInteger(originalId) || originalId < 1) continue;
    const targetId = idMap.get(originalId) ?? originalId;
    const existing = result[targetId];
    result[targetId] = existing ? mergeEditOverride(existing, value) : { ...value };
  }
  return result;
}

function areEditedMapsEqual(
  a: Record<number, PhraseEditOverride> | undefined,
  b: Record<number, PhraseEditOverride> | undefined,
): boolean {
  const keysA = a ? Object.keys(a) : [];
  const keysB = b ? Object.keys(b) : [];
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    const id = Number(key);
    const valA = a?.[id];
    const valB = b?.[id];
    if (!valA || !valB) return false;
    if (
      valA.zh !== valB.zh ||
      valA.en !== valB.en ||
      valA.category !== valB.category ||
      Boolean(valA.reverted) !== Boolean(valB.reverted) ||
      valA.updatedAt !== valB.updatedAt
    ) {
      return false;
    }
  }
  return true;
}

export function areSnapshotsContentEqual(a: SyncSnapshotV2, b: SyncSnapshotV2): boolean {
  if (a.vocabOverrides.deletedIds.length !== b.vocabOverrides.deletedIds.length) {
    return false;
  }
  const delA = [...a.vocabOverrides.deletedIds].sort((x, y) => x - y);
  const delB = [...b.vocabOverrides.deletedIds].sort((x, y) => x - y);
  for (let i = 0; i < delA.length; i += 1) {
    if (delA[i] !== delB[i]) return false;
  }

  if (a.vocabOverrides.added.length !== b.vocabOverrides.added.length) {
    return false;
  }
  const addedA = [...a.vocabOverrides.added].sort((x, y) => x.id - y.id);
  const addedB = [...b.vocabOverrides.added].sort((x, y) => x.id - y.id);
  for (let i = 0; i < addedA.length; i += 1) {
    const pA = addedA[i];
    const pB = addedB[i];
    if (
      pA.id !== pB.id ||
      pA.zh !== pB.zh ||
      pA.en !== pB.en ||
      pA.category !== pB.category
    ) {
      return false;
    }
  }

  if (!areEditedMapsEqual(a.vocabOverrides.edited, b.vocabOverrides.edited)) {
    return false;
  }

  return areProgressMapsEqual(a.progress, b.progress);
}

export function mergeSnapshots(
  basePhrases: PhraseItem[],
  local: SyncSnapshotV2,
  remote: SyncSnapshotV2,
  now = Date.now(),
): SyncSnapshotV2 {
  const baseIds = new Set(basePhrases.map((p) => p.id));

  const mergedDeletedSet = new Set<number>();
  for (const id of remote.vocabOverrides.deletedIds) {
    if (Number.isInteger(id) && id > 0) mergedDeletedSet.add(id);
  }
  for (const id of local.vocabOverrides.deletedIds) {
    if (Number.isInteger(id) && id > 0) mergedDeletedSet.add(id);
  }
  const mergedDeletedIds = Array.from(mergedDeletedSet).sort((a, b) => a - b);

  const usedIds = new Set<number>([...baseIds, ...mergedDeletedIds]);
  const byKey = new Map<string, PhraseItem>();
  const remoteIdMap = new Map<number, number>();
  const localIdMap = new Map<number, number>();

  for (const phrase of remote.vocabOverrides.added) {
    const key = makeDedupeKey(phrase.zh, phrase.en);
    const existing = byKey.get(key);
    if (existing) {
      remoteIdMap.set(phrase.id, existing.id);
      continue;
    }
    const assignedId = usedIds.has(phrase.id) ? nextFreeId(usedIds) : phrase.id;
    usedIds.add(assignedId);
    byKey.set(key, { ...phrase, id: assignedId });
    remoteIdMap.set(phrase.id, assignedId);
  }

  for (const phrase of local.vocabOverrides.added) {
    const key = makeDedupeKey(phrase.zh, phrase.en);
    const existing = byKey.get(key);
    if (existing) {
      localIdMap.set(phrase.id, existing.id);
      continue;
    }
    const assignedId = usedIds.has(phrase.id) ? nextFreeId(usedIds) : phrase.id;
    usedIds.add(assignedId);
    byKey.set(key, { ...phrase, id: assignedId });
    localIdMap.set(phrase.id, assignedId);
  }

  const added = Array.from(byKey.values());
  const remappedRemote = remapProgress(remote.progress, remoteIdMap);
  const remappedLocal = remapProgress(local.progress, localIdMap);

  const mergedProgress: ProgressMap = {};
  const allIds = new Set<number>([
    ...Object.keys(remappedRemote).map(Number),
    ...Object.keys(remappedLocal).map(Number),
  ]);

  for (const id of allIds) {
    const localItem = remappedLocal[id];
    const remoteItem = remappedRemote[id];
    if (localItem && remoteItem) {
      mergedProgress[id] = mergeWordProgress(localItem, remoteItem);
    } else if (localItem) {
      mergedProgress[id] = { ...localItem };
    } else if (remoteItem) {
      mergedProgress[id] = { ...remoteItem };
    }
  }

  const remappedRemoteEdited = remapEdited(remote.vocabOverrides.edited, remoteIdMap);
  const remappedLocalEdited = remapEdited(local.vocabOverrides.edited, localIdMap);
  const mergedEdited: Record<number, PhraseEditOverride> = {};
  const allEditedIds = new Set<number>([
    ...Object.keys(remappedRemoteEdited).map(Number),
    ...Object.keys(remappedLocalEdited).map(Number),
  ]);

  for (const id of allEditedIds) {
    const localEdit = remappedLocalEdited[id];
    const remoteEdit = remappedRemoteEdited[id];
    if (localEdit && remoteEdit) {
      mergedEdited[id] = mergeEditOverride(localEdit, remoteEdit);
    } else if (localEdit) {
      mergedEdited[id] = { ...localEdit };
    } else if (remoteEdit) {
      mergedEdited[id] = { ...remoteEdit };
    }
  }

  const vocabOverrides: SyncSnapshotV2['vocabOverrides'] = {
    added,
    deletedIds: mergedDeletedIds,
  };
  if (Object.keys(mergedEdited).length > 0) {
    vocabOverrides.edited = mergedEdited;
  }

  const draft: SyncSnapshotV2 = {
    version: 2,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, now),
    progress: mergedProgress,
    vocabOverrides,
  };

  if (areSnapshotsContentEqual(draft, remote)) {
    draft.updatedAt = remote.updatedAt;
  } else if (areSnapshotsContentEqual(draft, local)) {
    draft.updatedAt = local.updatedAt;
  }

  return draft;
}
