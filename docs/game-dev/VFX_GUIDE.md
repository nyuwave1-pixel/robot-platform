# 공용 VFX 엔진 사용 가이드 (lab games) — 대체됨

> **2026-12-04 병합 결정(사용자 선택):** 같은 날 두 세션이 각각 공용 FX 엔진을 만들었고, 사용자가 `tools/game-lab/templates/common/src/fx/` 엔진(포털도 사용)을 남기기로 했다. 이 문서가 설명하는 평면 파일 엔진(`src/fx*.js`, `test-fx.mjs`)은 삭제됐다. 현재 사용법은 `docs/game-dev/VFX_SYSTEM.md`. 아래는 기록용.

모든 GAME DEV LAB 게임이 같은 FX 코드를 씁니다. 원본은 한 곳뿐입니다.

| 파일 | 역할 |
|---|---|
| `tools/game-lab/templates/common/src/fx.js` | 진입점 `createFx()` · 오버레이 캔버스 · 루프 · 설정 패널 |
| `fx-particles.js` | 풀링된 파티클, 미리 그린 글로우 스프라이트, 화면 밖 컬링, 번개 |
| `fx-screen.js` | 트라우마 흔들림, 화면 플래시(초당 3회 제한), 비네트, 충격파, 전환, FX 시계(히트스톱·슬로모션) |
| `fx-combat.js` | 타격·데미지 숫자·넉백·처치·보스 격파·승리·레벨업·아이템 드롭·보상 팝업 |
| `fx-config.js` | 품질 단계(off/low/medium/high), 파티클 프리셋, 타격 무게별 수치 |
| `fx-pool.js` | 오브젝트 풀(가득 차면 가장 오래된 것부터 재사용) |

게임 폴더로의 복사: `node tools/game-lab/sync-fx.mjs` (main.js 가 `./fx.js` 를 import 하는 게임만).
`node tools/game-lab/sync-fx.mjs --check` 는 사본이 원본과 다르면 실패합니다. **게임 폴더의 fx*.js 를 직접 고치지 마세요.**

미리보기·부하 테스트 페이지: 저장소 루트에서 `python3 -m http.server 8765` → `http://localhost:8765/tools/game-lab/fx-preview/`.

## 원칙 (지시서 + Xyloforge game-detail-bar)

- **표현 전용.** FX 는 자체 투명 캔버스(`pointer-events:none`)에만 그립니다. 게임의 DOM·캔버스·씬·타이머·난수를 바꾸지 않습니다.
  FX 함수는 아무것도 반환하지 않으며, 점수·판정·충돌·결과·서버 검증은 FX 를 읽지 않습니다.
- **히트스톱·슬로모션은 FX 시계만 멈추거나 늦춥니다** (`fx.timeScale()`). 게임 로직 시간과 포털 서버 시간은 그대로입니다.
  흔들림·플래시 같은 화면 효과와 UI 는 실제 시간으로 움직입니다.
- 흔들림은 게임 레이어(`shakeTarget`)에만 걸리고 HUD 는 흔들리지 않습니다. 트라우마 방식(최대값, 제곱, 감쇠).
- 파티클 상한(low 120 / medium 320 / high 640), 데미지 숫자 상한(12/24/40). 넘치면 가장 오래된 것을 버립니다.
- 프레임 루프 안에서 객체를 만들지 않습니다(풀). 효과가 끝나면 루프가 멈추고 캔버스를 지웁니다.
- DPR 상한(low 1 / medium 1.5 / high 2). 글로우는 미리 그린 스프라이트, 매 프레임 shadowBlur/filter 없음.
- 화면 전체 플래시는 초당 3회까지. `prefers-reduced-motion` 이면 기본 흔들림 0, 플래시 0.3.
- 효과 연출용 난수는 별도 생성기 — 게임의 시드 난수를 소비하지 않습니다.
- 프레임이 느려지면(30프레임 평균 26ms 초과) 품질을 한 단계 자동으로 낮춥니다(low 아래로는 내리지 않음, 4초 간격).

## 설정

- URL `?fx=off|low|medium|high` (BIT PARK·airobotphysical iframe 에서도 동작)
- localStorage `<slug>.fx` = `{quality, shake 0..1, flashes 0..1, auto}`
- `createFx({toggle:true})` 이면 작은 ✦ 버튼과 설정 패널(품질 4단계, 흔들림 슬라이더, 번쩍임 슬라이더, 자동 낮춤)
- 코드: `fx.setQuality('low')`, `fx.set({shake:0.5})`, `fx.settings`
- 기본값: 터치 기기 medium, 그 외 high

## API

```js
import { createFx } from './fx.js';
const fx = createFx({
  slug: 'my-game',                 // 설정 저장 키
  shakeTarget: document.querySelector('#board'),   // 흔들 게임 레이어 (HUD 제외)
  toScreen: (x, y) => ({ x, y }),  // 게임 좌표 → 화면(CSS px). 없으면 {x,y} 를 화면 좌표로 봄
  toggle: { css: 'left:8px;bottom:8px' },          // 설정 버튼 (선택)
});
```

위치 인자: DOM 요소(중심), `{x, y}`(toScreen 으로 변환), `{x, y, screen:true}`(화면 좌표 그대로).

| 분류 | 호출 |
|---|---|
| 타격 | `fx.hit(t, {type:'light'|'normal'|'heavy'|'critical', color, element:'fire'|'ice'|…})` — 스파크·링·요소면 밝게 번쩍(Hit Flash)·흔들림·히트스톱 |
| 데미지 숫자 | `fx.damageNumber(t, 12, {critical, heal, color})` |
| 넉백 | `fx.knockback(t, {dir:{x,y}, power})` — 먼지, 요소면 짧게 밀림(translate 애니메이션) |
| 처치 | `fx.death(t, {type:'enemy'|'player'|'boss', color})` |
| 보스 격파 | `fx.bossDefeat(t, {radius, color})` — 연쇄 폭발·슬로모션·플래시·큰 충격파 |
| 폭발 | `fx.explosion(t, {type:'fire'|'ice'|'poison'|'energy', size})` |
| 화면 | `fx.shake({intensity, duration})` `fx.flash({color, alpha, duration})` `fx.vignette({color, strength, duration})` `fx.shockwave(t, {radius})` |
| 시간 | `fx.freeze({duration})` (≤160ms) `fx.slowMo({scale, duration})` — 표현 전용 |
| 전환 | `await fx.transition({duration, mid})` — FX 가 꺼져 있으면 mid() 를 즉시 실행 (게임 흐름은 FX 에 의존하지 않음) |
| 파티클 | `fx.burst(t, 'fire'|'ice'|'smoke'|'spark'|'explosion'|'energy'|'heal'|'poison'|'dust'|'confetti'|'coin', {count, color})` `fx.lightning(t, {from})` |
| 보상 | `fx.victory({text})` `fx.levelUp(t)` `fx.itemDrop(t)` `fx.reward(t, '+120 PP')` `fx.heal(t, n)` `fx.text(t, 'COMBO')` |
| 관리 | `fx.clear()` (재시작·일시정지·화면 전환 시) `fx.destroy()` `fx.stats()` |

## 게임에 붙이는 법

1. main.js 에서 `import { createFx } from './fx.js'` 후 `node tools/game-lab/sync-fx.mjs`.
2. 기존 효과를 먼저 찾고(흔들림, 플래시, 파티클, 숫자 팝업) **같은 효과를 두 번 그리지 않습니다** — 기존 것이 있으면 그대로 두거나 FX 로 대체하고, 없는 것만 추가.
3. 게임 이벤트(이미 화면에 그리기 위해 존재하는 것)에서 FX 를 호출합니다. 로직 함수·verify·levels 는 건드리지 않습니다.
4. 재시작·레벨 종료·일시정지에서 `fx.clear()`.
5. 그 게임 테스트(`npm test`)와 브라우저에서 실제 플레이로 확인.

게임별 연결 위치는 `docs/game-dev/VFX_RESEARCH.md` 의 "게임별 적용" 표에 있습니다.
