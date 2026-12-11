// PRISMINE levels. Append only (BIT PARK level numbers are positions in this list).
// layout: '.' gem · '#' hole · 'i' ice ×1 · 'I' ice ×2 · 'o' boulder (1 hit) · 'O' boulder (2 hits)
// goals: score · gem [[colour, count]] · ice (clear all) · boulder (break all). stars: score for ★ / ★★ / ★★★ —
// set by tools/calibrate.mjs from the test bot (★ = any clear, ★★ ≈ bot, ★★★ ≈ bot + 25 %).
// colours: 0 ruby · 1 sapphire · 2 emerald · 3 topaz · 4 amethyst · 5 diamond
export const LEVELS = [
  { id: 'l1', name: '첫 채굴', en: 'First Dig', seed: 101, colors: 5, moves: 18, goals: { score: 4900 }, stars: [1, 7800, 10500],
    tip: '이웃한 두 결정을 바꿔 같은 색 3개를 한 줄로', tipEn: 'Swap two neighbours to line up 3 of a colour',
    layout: ['........', '........', '........', '........', '........', '........', '........', '........'] },
  { id: 'l2', name: '푸른 광맥', en: 'Blue Vein', seed: 202, colors: 5, moves: 14, goals: { gem: [[1, 24]] }, stars: [1, 6000, 9400],
    tip: '4개를 맞추면 한 줄을 지우는 광선 결정이 생깁니다', tipEn: 'Match 4 to make a beam crystal that clears a line',
    layout: ['........', '........', '........', '........', '........', '........', '........', '........'] },
  { id: 'l3', name: '얼음 동굴', en: 'Ice Cave', seed: 303, colors: 5, moves: 14, goals: { ice: true }, stars: [1, 5800, 9000],
    tip: '얼음 위에서 결정을 터뜨리면 얼음이 깨집니다', tipEn: 'Pop crystals on the ice to break it',
    layout: ['........', '........', '..iiii..', '..iiii..', '..iiii..', '..iiii..', '........', '........'] },
  { id: 'l4', name: '바위 지대', en: 'Boulder Field', seed: 404, colors: 5, moves: 10, goals: { boulder: true }, stars: [1, 4100, 6400],
    tip: '바위 옆에서 맞추거나 폭발에 휘말리게 하면 부서집니다', tipEn: 'Match next to a boulder or blast it to break it',
    layout: ['........', '........', '.o....o.', '........', '...oo...', '........', '.o....o.', '........'] },
  { id: 'l5', name: '두 갈래 굴', en: 'Forked Tunnel', seed: 505, colors: 5, moves: 20, goals: { score: 1600 }, stars: [1, 2800, 4300],
    tip: 'ㄱ·ㅗ 모양으로 맞추면 주변을 터뜨리는 폭탄, 5개 한 줄이면 프리즘', tipEn: 'L or T shapes make a bomb; 5 in a row makes a prism',
    layout: ['###..###', '###..###', '........', '........', '........', '........', '...##...', '...##...'] },
  { id: 'l6', name: '두꺼운 얼음', en: 'Thick Ice', seed: 606, colors: 5, moves: 31, goals: { ice: true }, stars: [1, 10900, 17300],
    tip: '두꺼운 얼음은 두 번 깨야 합니다', tipEn: 'Thick ice takes two hits',
    layout: ['........', '........', '........', 'IIIIIIII', 'iiiiiiii', '........', '........', '........'] },
  { id: 'l7', name: '혼합 광맥', en: 'Mixed Vein', seed: 707, colors: 6, moves: 26, goals: { gem: [[0, 20], [3, 20]] }, stars: [1, 4300, 5900],
    layout: ['........', '........', '........', '........', '........', '........', '........', '........'] },
  { id: 'l8', name: '단단한 암반', en: 'Bedrock', seed: 808, colors: 5, moves: 20, goals: { boulder: true, ice: true }, stars: [1, 5700, 12300],
    layout: ['........', '.O....O.', '........', '..iiii..', '..iiii..', '........', '.O....O.', '........'] },
  { id: 'l9', name: '모래시계', en: 'Hourglass', seed: 909, colors: 5, moves: 36, goals: { ice: true }, stars: [1, 6200, 9700],
    layout: ['..iiii..', '.iiiiii.', '#..ii..#', '##....##', '##....##', '#..ii..#', '.iiiiii.', '..iiii..'] },
  { id: 'l10', name: '프리즘 심장', en: 'Prism Heart', seed: 1010, colors: 6, moves: 51, goals: { ice: true, score: 6000 }, stars: [1, 8200, 10800],
    layout: ['........', '.iiiiii.', '.iIIIIi.', '.iI..Ii.', '.iI..Ii.', '.iIIIIi.', '.iiiiii.', '........'] },
  { id: 'l11', name: '무너진 갱도', en: 'Collapsed Shaft', seed: 1111, colors: 6, moves: 32, goals: { boulder: true, gem: [[4, 24]] }, stars: [1, 4600, 7500],
    layout: ['........', '........', 'o.o..o.o', '........', '.O.OO.O.', '........', '........', '........'] },
  { id: 'l12', name: '광산의 코어', en: 'Mine Core', seed: 1212, colors: 6, moves: 57, goals: { ice: true, boulder: true, score: 8000 }, stars: [1, 9900, 12100],
    layout: ['........', '.iiiiii.', '.io..oi.', '.i.OO.i.', '.i.OO.i.', '.io..oi.', '.iiiiii.', '........'] },
];
