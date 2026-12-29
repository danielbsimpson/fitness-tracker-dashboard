import { createDefaultTrainingState } from '../data/templateData';
import {
  makeInitialTrainingBlock,
  validateAndNormalizeMultiBlockState,
} from './storage';
import type {
  MultiBlockWorkbookState,
  TrainingBlock,
  TrainingState,
} from './types';

export function createInitialBlock(
  state: TrainingState = createDefaultTrainingState(),
  now = Date.now()
): TrainingBlock {
  return makeInitialTrainingBlock(state, now);
}

export function createDefaultMultiBlockState(now = Date.now()): MultiBlockWorkbookState {
  return {
    version: 2,
    activeBlockId: 'block-1',
    blocks: [createInitialBlock(createDefaultTrainingState(), now)],
  };
}

export function migrateToMultiBlockState(
  raw: unknown,
  now = Date.now()
): MultiBlockWorkbookState | null {
  return validateAndNormalizeMultiBlockState(raw, now);
}

export function getBlockById(
  store: MultiBlockWorkbookState,
  blockId: string
): TrainingBlock | undefined {
  return store.blocks.find((b) => b.id === blockId);
}

export function getActiveBlock(store: MultiBlockWorkbookState): TrainingBlock {
  return (
    store.blocks.find((b) => b.id === store.activeBlockId) ??
    store.blocks[store.blocks.length - 1]
  );
}

export function updateBlockState(
  store: MultiBlockWorkbookState,
  blockId: string,
  nextState: TrainingState,
  updatedAt = Date.now()
): MultiBlockWorkbookState {
  let changed = false;
  const blocks = store.blocks.map((b) => {
    if (b.id !== blockId) return b;
    changed = true;
    return {
      ...b,
      updatedAt: Math.max(b.updatedAt, Math.round(updatedAt)),
      state: nextState,
    };
  });
  return changed ? { ...store, blocks } : store;
}

export function appendBlock(
  store: MultiBlockWorkbookState,
  block: TrainingBlock,
  makeActive = true
): MultiBlockWorkbookState {
  if (store.blocks.some((b) => b.id === block.id)) {
    return makeActive && store.activeBlockId !== block.id
      ? { ...store, activeBlockId: block.id }
      : store;
  }
  const blocks = [...store.blocks, block].sort((a, b) => a.blockNumber - b.blockNumber);
  return {
    ...store,
    activeBlockId: makeActive ? block.id : store.activeBlockId,
    blocks,
  };
}

export function setActiveBlockId(
  store: MultiBlockWorkbookState,
  blockId: string
): MultiBlockWorkbookState {
  if (store.activeBlockId === blockId) return store;
  if (!store.blocks.some((b) => b.id === blockId)) return store;
  return {
    ...store,
    activeBlockId: blockId,
  };
}
