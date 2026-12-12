// Korean / English UI text. Korean is the source string; English comes from UI below. L toggles, ?lang=en|ko overrides,
// the browser language picks the first time. Unit and mission names come from logic.js (name / en).
import { UNITS } from './logic.js';
const KEY = 'arena-tactics.lang';
let lang = (() => { const q = new URLSearchParams(globalThis.location?.search || '').get('lang'); if (q === 'en' || q === 'ko') return q;
  try { const s = localStorage.getItem(KEY); if (s) return s; } catch { /* private */ } return (globalThis.navigator?.language || 'ko').startsWith('ko') ? 'ko' : 'en'; })();
export const getLang = () => lang;
export function setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* private */ } document.documentElement.lang = l; }
const UI = {
  '안내 끄기': 'Hide tips', '상자(▣) 위에 서면 원거리 피해 −2, 고지(▲)에서 쏘면 +1 · 실수하면 Z 로 되돌리기': 'Standing on crates (▣) cuts ranged damage by 2, shooting from high ground (▲) adds 1 · Z undoes a mistake',
  '모두 움직였습니다 — 턴 종료(E)를 누르면 적이 움직입니다': 'Everyone has moved — End turn (E) and the enemy moves',
  '적을 눌러 보세요 — 붉은 칸이 다음 턴에 적이 닿는 범위입니다': 'Tap an enemy — red squares show what it can reach next turn',
  '파란 테두리 아군(선봉·사수·의무병)을 눌러 선택하세요': 'Tap one of your blue units (Vanguard, Ranger, Medic) to select it',
  '이 아군은 행동을 마쳤습니다 — 다른 아군을 고르거나 턴 종료(E)': 'This unit is done — pick another or End turn (E)',
  '붉은 적을 눌러 공격하세요 — 숫자가 줄 피해입니다': 'Tap a red enemy to attack — the number is the damage you will deal',
  '파란 칸을 눌러 이동하세요 ({u} {n}칸) — 이동한 뒤에도 공격할 수 있습니다': 'Tap a blue square to move ({u}: {n} squares) — you can still attack after moving',
  '닿는 적이 없습니다 — 대기를 누르거나 다른 아군을 고르세요': 'No enemy in reach — Wait, or pick another unit',
  '세 명의 분대로 AI 적과 싸우는 턴제 전술. 확률 없음 — 같은 명령이면 언제나 같은 결과.': 'Turn-based tactics: a squad of three against AI squads. No dice — the same orders always give the same result.',
  '기준 {par}턴 이내': 'par {par} turns', '최고 {g} ({t}턴)': 'best {g} ({t} turns)', '기록 없음': 'not cleared yet', '🛒 PP 상점': '🛒 PP shop',
  '🛡️ 선봉 체력 14·근접 5 · 🏹 사수 체력 10·사거리 4·4 피해 · ✚ 의무병 체력 9·치료 4 — 상자(▣) 위는 원거리 피해 −2, 고지(▲)에서 쏘면 사거리·피해 +1':
    '🛡️ Vanguard 14 HP · melee 5 · 🏹 Ranger 10 HP · range 4 · 4 damage · ✚ Medic 9 HP · heals 4 — crates (▣) take −2 ranged damage, shooting from high ground (▲) adds +1 range and damage',
  '등급: 전원 생존 + 기준 턴 이내 S · 전원 생존 A · 2명 B · 1명 C': 'Grades: all alive within par S · all alive A · two B · one C',
  '거기까지 갈 수 없습니다': 'Too far to move there', '사거리 밖이거나 벽에 가립니다': 'Out of range or behind a wall', '이미 움직였습니다': 'Already moved',
  '이미 행동했습니다': 'Already acted', '치료할 수 없습니다': 'Cannot heal that', '턴 {t}/{n} · 기준 {par}': 'Turn {t}/{n} · par {par}',
  '체력': 'HP', '이동': 'move', '사거리': 'range', '피해': 'damage', '치료': 'heal', ' — 붉은 칸: 다음 턴에 닿는 범위': ' — red squares: what it can hit next turn',
  '아군을 눌러 선택하세요': 'Click one of your units', '행동 끝': 'done', '이동함': 'moved', '대기': 'ready', '쓰러짐': 'down',
  '대기 ': 'Wait', '되돌리기 (Z)': 'Undo (Z)', '턴 종료 (E)': 'End turn (E)', '{t}턴': 'T{t}', '임무 선택': 'Missions',
  '임무 완료': 'Mission complete', '임무 실패': 'Mission failed', '{n}점': '{n} pts', '{t}턴 · 생존 {a}/3 · 남은 체력 {h}': '{t} turns · {a}/3 alive · {h} HP left',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '다시': 'Retry', '다음 임무': 'Next mission', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', 'English': '한국어',
  '👁 경계 (G)': '👁 Guard (G)', '경계 중': 'on guard', '⚠ 위험 범위 보기 (T)': '⚠ Show danger zone (T)', '⚠ 위험 범위 끄기 (T)': '⚠ Hide danger zone (T)',
  '경계 태세 — 적 턴에 사거리 안으로 들어오는 첫 적을 공격합니다': 'On guard — hits the first enemy that enters range during the enemy turn',
  '공격 대신 지켜보다가 적 턴에 사거리 안으로 들어온 첫 적을 먼저 공격': 'Instead of attacking, watch: hits the first enemy that enters range during the enemy turn, before it acts',
  '👁 경계(G): 공격 대신 지켜보다가 적 턴에 사거리 안으로 들어온 첫 적을 먼저 공격 · ⚠ 위험 범위(T): 모든 적이 다음 턴에 닿는 칸':
    '👁 Guard (G): instead of attacking, hit the first enemy that enters range during the enemy turn · ⚠ Danger zone (T): every square the enemies can hit next turn',
  '진홍 분대 깃발': 'Crimson squad banner', '내 분대의 표시 색이 진홍빛으로 바뀝니다.': 'Your squad is marked in crimson.',
  '야간 전장': 'Night battlefield', '전장 보드가 달빛 야간 테마로 바뀝니다.': 'The board turns to a moonlit night theme.',
};
const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s);
export const tr = (ko, v) => fill(lang === 'en' && UI[ko] != null ? UI[ko] : ko, v);
export const unitName = (kind) => (lang === 'en' ? UNITS[kind].en : UNITS[kind].name);
export const missionName = (m) => (lang === 'en' ? m.en : m.name);
/** Battle log lines are written in Korean by the rules; swap unit names for English. */
export function logLine(msg) {
  if (lang !== 'en') return msg;
  let s = msg; for (const k of Object.keys(UNITS)) s = s.split(UNITS[k].name).join(UNITS[k].en);
  return s.replace(' (쓰러짐)', ' (down)');
}
