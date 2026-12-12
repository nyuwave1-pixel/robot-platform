// BIT PARK level list (verify(levelIndex0, proof)): one entry per stage. Append only — indices are stored with scores.
import { STAGES, RUN } from './logic.js';
export const LEVELS = [...STAGES.map((s) => ({ id: s.id, level: s.id })), { id: RUN.id, level: RUN.id }];   // index 3 = arcade run (all stages, one set of lives)
