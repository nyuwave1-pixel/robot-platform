// BIT PARK level list (verify(levelIndex0, proof)): one entry per night. Append only — indices are stored with scores.
import { NIGHTS } from './logic.js';
export const LEVELS = NIGHTS.map((n) => ({ id: n.id, level: n.id }));
