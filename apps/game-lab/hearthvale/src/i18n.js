// Korean / English UI text for HEARTHVALE. Korean is the source string; English comes from UI below. L toggles, ?lang=en|ko
// overrides, the browser language picks the first time. Crop and villager names come from logic.js (name / en).
import { CROPS, VILLAGERS } from './logic.js';
const KEY = 'hearthvale.lang';
let lang = (() => { const q = new URLSearchParams(globalThis.location?.search || '').get('lang'); if (q === 'en' || q === 'ko') return q;
  try { const s = localStorage.getItem(KEY); if (s) return s; } catch { /* private */ } return (globalThis.navigator?.language || 'ko').startsWith('ko') ? 'ko' : 'en'; })();
export const getLang = () => lang;
export function setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* private */ } document.documentElement.lang = l; }
const UI = {
  '상점': 'shop', '보유 {pp} {u} · 결제는 BIT PARK 포털이 확인 창을 띄운 뒤 서버에서 처리합니다.': 'You have {pp} {u} · BIT PARK asks you to confirm, then its server takes payment.',
  '오늘의 도전': 'Daily challenge', '최고 {n}': 'best {n}', '오늘 최고 {n}': "today's best {n}", ' · 갱신!': ' · new best!', '오늘은 모두가 같은 날씨·시세의 초원 마을에서 겨룹니다': 'Today everyone farms Meadow Village with the same weather and prices',
  // levels, villagers
  '초원 마을': 'Meadow Village', '골짜기': 'The Valley', '가뭄 여름': 'Drought Summer', '빈손 출발': 'Empty Pockets',
  '제빵사': 'baker', '대장장이': 'smith', '꽃집 주인': 'florist',
  '하루 기력 +2 (파이를 나눠 줌)': '+2 energy a day (she shares pie)', '밭 갈기 기력 2 → 1 (새 괭이)': 'tilling costs 1 energy instead of 2 (a new hoe)', '씨앗 20% 할인': 'seeds 20% off',
  // title / shop
  '28일 동안 밭을 가꾸고 마을 사람과 친해지세요. 날씨와 시세는 시즌마다 정해져 있습니다.': 'Tend your farm for 28 days and make friends in the village. Weather and prices are fixed for each season.',
  '목표 {t}점 · 기력 {e} · 시작 {c}G': 'goal {t} pts · energy {e} · start {c}G', ' · 물 주기 기력 2': ' · watering costs 2', '이어 하기 — {l} {d}일째': 'Continue — {l}, day {d}', ' (자유 모드)': ' (free mode)',
  '🛒 PP 상점': '🛒 PP shop', '자유 농장 모드': 'Free farm mode', '점수 = 골드 + 하트 × 40 · 목표를 넘기면 BIT PARK 검증 기록, 등급(S/A/B/C)에 따라 airobotphysical RP':
    'Score = gold + hearts × 40 · beat the goal for a verified BIT PARK record; airobotphysical RP by grade (S/A/B/C)',
  'PP 상점': 'PP shop', '보유 PP {pp} · 결제는 BIT PARK 포털이 확인 창을 띄운 뒤 서버에서 처리합니다.': 'You have {pp} PP · BIT PARK asks you to confirm, then its server takes payment.',
  '이 포털에서는 아직 게임 상점을 쓸 수 없습니다.': 'This portal does not offer the game shop yet.', 'BIT PARK에서 이 게임을 열면 PP(포털 포인트)로 살 수 있습니다.': 'Open this game on BIT PARK to buy with PP (portal points).',
  '유료 아이템은 꾸미기·연습 모드뿐이라 순위 점수에는 영향이 없습니다.': 'Paid items are cosmetics and a practice mode only: ranked scores are not affected.',
  '보유': 'Owned', '구매': 'Buy', '닫기': 'Close', '포털 확인 창을 기다리는 중…': 'Waiting for the portal to confirm…', '구매 완료! ': 'Purchased! ', '구매하지 못했습니다': 'Purchase failed',
  'BIT PARK에 로그인해야 합니다': 'Sign in to BIT PARK first', 'PP가 부족합니다': 'Not enough PP', '이미 가지고 있습니다': 'Already owned', '구매를 취소했습니다': 'Purchase cancelled',
  '지금은 판매하지 않는 아이템입니다': 'Not on sale right now', '이 포털은 아직 게임 상점을 지원하지 않습니다': 'This portal does not support the game shop yet', '포털이 응답하지 않습니다': 'The portal did not answer',
  '벚꽃 농장 테마': 'Cherry blossom farm theme', '밭·집·하늘을 벚꽃 색으로 바꿉니다.': 'Fields, house and sky turn cherry-blossom pink.',
  '고양이 친구 보리': 'Bori the farm cat', '농장에 고양이가 함께 삽니다 (점수와 무관).': 'A cat lives on your farm (no effect on score).',
  '원하는 시드·마을로 연습. 순위·RP·PP에 들어가지 않습니다.': 'Practise any seed and village. Not ranked, no RP or PP.',
  '순위·RP·PP에 들어가지 않는 연습 모드입니다.': 'A practice mode: not ranked, no RP or PP.', '마을': 'Village', '시드': 'Seed', '시작': 'Start',
  // game screen
  '맑음': 'Sunny', '비 — 심은 밭이 저절로 젖음': 'Rain — planted plots get watered', '폭풍 — 마을이 문을 닫음': 'Storm — the village is closed', '비': 'Rain', '폭풍': 'Storm',
  '/{n}일': '/{n} days', '내일 {w}': 'tomorrow {w}', '🎪 수확 축제 — 호박 1.5배': '🎪 Harvest festival — pumpkins ×1.5', '기력': 'Energy', '점수 {s} / {t}': 'score {s} / {t}', '자유 모드': 'Free mode',
  '밭': 'Farm', '갈기 {t} · 심기 1 · 물 {w} · 수확 1': 'till {t} · plant 1 · water {w} · harvest 1', '💧 물·수확': '💧 Water · harvest', '이번 시즌 안에 다 자라지 않습니다': 'Will not ripen before the season ends',
  '{d}일': '{d}d', '·{r}일마다': '·every {r}d', '폭풍 — 닫힘': 'Storm — closed', '{n}개': '×{n}', ' 팔기': ' sell', '🌙 잠자기 (다음 날)': '🌙 Sleep (next day)', '메뉴': 'Menu', '{d}일 · ': 'Day {d} · ',
  '갈기 (기력 {t})': 'Till (energy {t})', '심기': 'Plant', ' · 젖음': ' · watered', '{i} 좋아함': 'likes {i}', '하트 {n}개: ': '{n} hearts: ', '대화': 'Talk', '선물': 'Gift',
  '기력이 부족합니다 — 잠자리에 드세요': 'Out of energy — go to bed', '골드가 부족합니다': 'Not enough gold', '이미 무언가 자라고 있습니다': 'Something is already growing here', '이미 갈아 둔 밭입니다': 'Already tilled',
  '아직 다 자라지 않았습니다': 'Not ripe yet', '물을 줄 작물이 없습니다': 'Nothing to water', '폭풍이라 마을이 문을 닫았습니다': 'The village is closed for the storm', '오늘은 이미 했습니다': 'Already done today',
  '가진 것이 없습니다': 'You have none', '심을 씨앗을 고르세요': 'Pick a seed to plant', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)',
  // result
  '풍성한 계절!': 'A bountiful season!', '계절이 끝났습니다': 'The season is over', '{n}점': '{n} pts', '골드 {c}G · 하트 {h}개 · 목표 {t}점 · 판매 {s}G': 'gold {c}G · {h} hearts · goal {t} · sold {s}G',
  '자유 모드 — 기록·포인트 없음': 'Free mode — no records or points', 'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}',
  '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points', '처음으로': 'Back to title',
};
const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s);
export const tr = (ko, v) => fill(lang === 'en' && UI[ko] != null ? UI[ko] : ko, v);
export const crop = (c) => (lang === 'en' ? CROPS[c].en : CROPS[c].name);
export const villager = (v) => (lang === 'en' ? VILLAGERS[v].en : VILLAGERS[v].name);
/** The rules write the season log in Korean; rewrite its two sentence shapes for English. */
export function logLine(msg) {
  if (lang !== 'en') return msg;
  let m = /^(.+) (\d+)개 판매 \+(\d+)$/.exec(msg);
  if (m) { const c = Object.keys(CROPS).find((k) => CROPS[k].name === m[1]); return `Sold ${m[2]} ${c ? CROPS[c].en : m[1]} +${m[3]}G`; }
  m = /^(.+)와\(과\) 친해졌다 — (.+)$/.exec(msg);
  if (m) { const v = Object.keys(VILLAGERS).find((k) => VILLAGERS[k].name === m[1]); return `${v ? VILLAGERS[v].en : m[1]} is now your friend — ${tr(m[2])}`; }
  return msg;
}
