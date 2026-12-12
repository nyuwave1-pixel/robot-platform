// BIT PARK level list (verify(levelIndex0, proof)): three circuits in career order. `rivalSkill` (and `width`, when a level sets one) are race
// rules (createRace reads them), `name` is only shown. A podium on one circuit opens the next (logic.js trackUnlocked).
import { CIRCUIT, HARBOR, SUMMIT } from './logic.js';
export const LEVELS = [
  { id: 'CIRCUIT', name: '서킷', control: CIRCUIT, laps: 3 },
  { id: 'HARBOR', name: '하버', control: HARBOR, laps: 3, rivalSkill: 0.02 },
  { id: 'SUMMIT', name: '서밋', control: SUMMIT, laps: 2, rivalSkill: 0.04 },
];
