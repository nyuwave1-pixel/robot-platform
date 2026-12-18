// BIT PARK level list (verify(levelIndex0, proof)): one entry per hole. Append only — indices are stored with scores.
import { HOLES } from './logic.js';
export const LEVELS = HOLES.map((h) => ({ id: h.id, level: h.id, par: h.par }));
