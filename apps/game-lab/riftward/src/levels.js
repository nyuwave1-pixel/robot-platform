// BIT PARK level list (verify(levelIndex0, proof)): one entry per map. Append only — indices are stored with scores.
import { LEVELS as MAPS } from './logic.js';
export const LEVELS = MAPS.map((L) => ({ id: L.id, level: L.id }));
