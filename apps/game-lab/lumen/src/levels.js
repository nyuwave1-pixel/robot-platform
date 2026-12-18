// BIT PARK level list (verify(levelIndex0, proof)): one entry per puzzle. Append only — indices are stored with scores.
import { PUZZLES } from './levels-data.js';
export const LEVELS = PUZZLES.map((p) => ({ id: p.id, level: p.id, par: p.par }));
export { PUZZLES };
