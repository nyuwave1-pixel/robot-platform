// BIT PARK level list (verify(levelIndex0, proof)): one entry per room. Append only — indices are stored with scores.
import { ROOMS } from './rooms.js';
export const LEVELS = ROOMS.map((r) => ({ id: r.id, level: r.id, par: r.par }));
