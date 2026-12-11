// BIT PARK level list (verify(levelIndex0, proof)): one entry per stage. Append only — indices are stored with scores.
import { STAGES } from './logic.js';
export const LEVELS = STAGES.map((s) => ({ id: s.id, level: s.id, par: s.par }));
