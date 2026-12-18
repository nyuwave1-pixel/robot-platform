// HARBOR REEL rules. Pure and deterministic: one input bit per 1/60 s tick (1 = button held), a seeded RNG per stage,
// so the score server can replay a run from its inputs (verify.js). Fish data, bites and the line fight are
// Tidewater's (MIT, src/tidewater/, unchanged); the stages, the trip clock, casting, striking and scoring are ours.
import { FISH, fishValue, fishLengthCm } from './tidewater/FishTable.js';
import { habitatAt, pickSpecies, rollWeight, biteDelay } from './tidewater/Bites.js';
import { CatchMinigame } from './tidewater/CatchMinigame.js';

export const TPS = 60, DT = 1 / TPS;
export const MAX_TICKS = 240 * TPS;
export const BITE_WINDOW = 0.75;   // s the bobber stays under: press inside it to set the hook
const FLY = 0.7, LANDED = 1.4, LOST = 1.1, SPOOK = 2.5;
const q = (x) => Math.round(x * 1e9) / 1e9;   // per-tick rounding: last-bit Math.exp/pow differences between JS engines can't grow

// depth: [ metres from the pier end, water depth ] points; reef: [ from, to ] metres or null
export const STAGES = [
  { id: 'dawn-pier', name: '새벽 부두', hour: 6.5, seed: 101, limit: 90, goal: 50, maxCast: 16, lineKg: 4, reel: 1.5,
    depth: [[0, 2.5], [8, 3.5], [24, 6]], reef: null, tip: '눌렀다 떼면 던집니다. 찌가 잠기면 바로 누르고, 줄이 너무 팽팽하면 잠깐 떼세요!' },
  { id: 'noon-reef', name: '한낮 산호초', hour: 12.5, seed: 202, limit: 100, goal: 90, maxCast: 30, lineKg: 4, reel: 1.5,
    depth: [[0, 2], [10, 4], [30, 9]], reef: [12, 22], tip: '산호초 위로 던지면 색이 고운 물고기가 뭅니다' },
  { id: 'dusk-bay', name: '해질녘 만', hour: 18.5, seed: 303, limit: 110, goal: 65, maxCast: 36, lineKg: 2, reel: 1.6,
    depth: [[0, 3], [12, 7], [36, 16]], reef: [6, 12], tip: '해질녘에는 전갱이와 노랑꼬리가 활발합니다' },
  { id: 'offshore', name: '먼바다', hour: 7, seed: 404, limit: 120, goal: 140, maxCast: 44, lineKg: 5, reel: 1.8,
    depth: [[0, 8], [14, 20], [44, 34]], reef: [4, 10], tip: '멀리 던질수록 깊고, 큰 고기가 삽니다' },
  { id: 'night-giant', name: '밤의 은빛 거인', hour: 22, seed: 505, limit: 140, goal: 100, maxCast: 30, lineKg: 5, reel: 1.7,
    depth: [[0, 4], [10, 7], [30, 12]], reef: null, tip: '밤에는 거대한 타폰이 부두 근처를 돕니다. 줄이 끊기지 않게!' },
];

export const KO = {
  silverside: '은멸치', mullet: '숭어', needlefish: '동갈치', sergeant: '줄자리돔', grunt: '줄무늬 하스돔', yellowtail: '노랑꼬리 도미',
  chromis: '파랑 자리돔', tang: '블루탱', wrasse: '호그피시', parrot: '비늘돔', angel: '퀸 엔젤피시', jack: '전갱이',
  barracuda: '창꼬치', grouper: '나소 그루퍼', redSnapper: '붉은 퉁돔', tuna: '블랙핀 참치', mahi: '만새기', tarpon: '타폰',
};

export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function depthAt(st, d) {
  const p = st.depth; if (d <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (d <= p[i][0]) { const [x0, y0] = p[i - 1], [x1, y1] = p[i]; return y0 + (y1 - y0) * (d - x0) / (x1 - x0); }
  return p[p.length - 1][1];
}
export function spotAt(st, d) {
  const reefDist = st.reef ? (d < st.reef[0] ? st.reef[0] - d : d > st.reef[1] ? d - st.reef[1] : -Math.min(d - st.reef[0], st.reef[1] - d)) : 99;
  return habitatAt({ depth: depthAt(st, d), reefDist, pierDist: d });
}
export const castDistance = (st, power) => 3 + Math.max(0, Math.min(1, power)) * (st.maxCast - 3);
// charge meter: up and down while held, 1.3 s per sweep
export const chargePower = (ticks) => { const x = (ticks / (1.3 * TPS)) % 2; return x < 1 ? x : 2 - x; };

export function newGame(id) {
  const st = STAGES.find((s) => s.id === id); if (!st) throw new Error('stage ' + id);
  return { st, rnd: rng(st.seed), t: 0, held: false, phase: 'aim', pt: 0, charge: 0, power: 0, dist: 0, wait: 0, species: null, kg: 0,
    fight: null, money: 0, catches: [], lost: 0, missed: 0, spooked: 0, last: null, result: null };
}
const go = (S, phase) => { S.phase = phase; S.pt = 0; };
const newWait = (S) => { S.wait = Math.round(biteDelay(spotAt(S.st, S.dist), S.st.hour, S.rnd) * TPS); };

/** One tick. code: 1 button held, 0 released. Returns false once the trip is over. */
export function step(S, code) {
  if (S.result) return false;
  const held = code === 1, press = held && !S.held, release = !held && S.held; S.held = held;
  S.t++; S.pt++;
  switch (S.phase) {
    case 'aim':
      if (held) S.charge++;
      if (release && S.charge > 0) { S.power = q(chargePower(S.charge)); S.dist = q(castDistance(S.st, S.power)); S.charge = 0; go(S, 'fly'); }
      break;
    case 'fly':
      if (S.pt >= FLY * TPS) { newWait(S); go(S, 'wait'); }
      break;
    case 'wait':
      if (press) { S.spooked++; S.wait += SPOOK * TPS; }   // striking at nothing scares the fish off for a while
      if (S.pt >= S.wait) {
        S.species = pickSpecies(spotAt(S.st, S.dist), S.st.hour, S.rnd);
        if (S.species) go(S, 'bite'); else { S.last = { kind: 'empty' }; go(S, 'lost'); }
      }
      break;
    case 'bite':
      if (press) {
        S.kg = q(rollWeight(S.species, S.rnd));
        S.fight = new CatchMinigame({ species: S.species, kg: S.kg, lineKg: S.st.lineKg, reelSpeed: S.st.reel, distance: S.dist, rng: S.rnd });
        go(S, 'fight');
      } else if (S.pt >= BITE_WINDOW * TPS) { S.missed++; newWait(S); go(S, 'wait'); }
      break;
    case 'fight': {
      const g = S.fight, r = g.update(DT, held);
      for (const k of ['tension', 'distance', 'stamina', 'surge', 'slack', 'time', 'overload', '_nextSurge', '_surgeT']) g[k] = q(g[k]);
      if (r === 'caught') {
        const value = fishValue(S.species, S.kg);
        S.money += value; S.last = { kind: 'caught', species: S.species, kg: S.kg, cm: Math.round(fishLengthCm(S.species, S.kg)), value };
        S.catches.push(S.last); go(S, 'landed');
      } else if (r !== 'fighting') { S.lost++; S.last = { kind: r, species: S.species, kg: S.kg }; go(S, 'lost'); }
      break;
    }
    case 'landed': if (S.pt >= LANDED * TPS) { S.fight = null; go(S, 'aim'); } break;
    case 'lost': if (S.pt >= LOST * TPS) { S.fight = null; go(S, 'aim'); } break;
  }
  if (S.t >= S.st.limit * TPS) S.result = finish(S);
  return !S.result;
}

export function grade(st, money) { const r = money / st.goal; return r >= 2 ? 'S' : r >= 1.5 ? 'A' : r >= 1 ? 'B' : r >= 0.6 ? 'C' : 'D'; }
function finish(S) {
  const won = S.money >= S.st.goal;
  return { won, score: S.money, grade: grade(S.st, S.money), seconds: S.st.limit, fish: S.catches.length, lost: S.lost };
}

export const fishName = (id) => KO[id] || FISH[id]?.name || id;

const enc = ['.', 'H'];
export function encodeInputs(codes) { const out = []; let i = 0; while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i]) j++; out.push(enc[codes[i]] + (j - i)); i = j; } return out.join(','); }
export function decodeInputs(str, max = MAX_TICKS) {
  const out = []; if (!str) return out;
  for (const tok of str.split(',')) { const c = enc.indexOf(tok[0]), n = Number(tok.slice(1)); if (c < 0 || !Number.isInteger(n) || n < 1 || out.length + n > max) throw new Error('bad token ' + tok); for (let k = 0; k < n; k++) out.push(c); }
  return out;
}
