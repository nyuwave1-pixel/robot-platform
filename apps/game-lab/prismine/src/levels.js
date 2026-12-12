// BIT PARK level list (verify(levelIndex0, proof)): one entry per level. Append only — indices are stored with scores.
import { LEVELS as DATA } from './levels-data.js';
export const LEVELS = DATA.map((l) => ({ id: l.id, level: l.id, moves: l.moves, stars: l.stars }));
