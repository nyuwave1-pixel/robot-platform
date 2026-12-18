// BIT PARK level list (verify(levelIndex0, proof)): one entry per stage. Append only — indices are stored with scores.
import { LEVELS as STAGES } from './logic.js';
export const LEVELS = STAGES.map((L) => ({ id: L.id, level: L.id }));
