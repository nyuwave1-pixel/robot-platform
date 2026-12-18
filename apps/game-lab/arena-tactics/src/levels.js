// BIT PARK level list (verify(levelIndex0, proof)): one entry per mission. Append only — indices are stored with scores.
import { MISSIONS } from './logic.js';
export const LEVELS = MISSIONS.map((m) => ({ id: m.id, mission: m.id }));
