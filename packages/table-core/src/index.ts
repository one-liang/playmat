/**
 * 牌桌狀態套件：前端、伺服器、單人牌桌共用的同一份規則。
 * 不依賴任何介面或執行環境（見 docs/adr/0003）。
 */

/** 前後端連線協定的版本，兩邊不一致時拒絕連線。 */
export const PROTOCOL_VERSION = 3;

export type * from './types';
export { cryptoRng, seededRng, type RandomSource, type Rng } from './rng';
export { createTable } from './table';
export {
  PROFILE_LIMITS,
  parseProfile,
  validateLayout,
  validateProfile,
  type LayoutProblem,
  type ProfileProblem,
} from './profile';
export { projectEntry, projectFor, seenImages } from './projection';
export { canSee, canUndo, seesCard } from './rules';
export { addWin, apply, forfeit, runSetup, type SetupResult } from './operations';
export { checkDeck, matchKey, type DeckCheck, type DeckCheckEntry, type NameCount } from './deck';
export {
  addCounts,
  createSimulation,
  emptyCounts,
  type SimCard,
  type SimCounts,
  type SimTarget,
  type Simulation,
  type SimulationProblem,
  type SimulationResult,
} from './simulate';
export { deserialize, serialize } from './snapshot';
export * from './protocol';
