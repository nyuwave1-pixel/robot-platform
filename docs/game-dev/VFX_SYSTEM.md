# 공용 VFX 엔진 (BIT PARK 게임 랩)

모든 랩 게임(지금 7개, 앞으로 만들 게임 포함)이 같이 쓰는 화면 효과 엔진입니다. 게임마다 따로 만들지 않고
한 곳(`tools/game-lab/templates/common/src/fx/`)에서 고치면 모든 게임에 같은 코드가 복사됩니다.

> **원칙 — 효과는 그리기만 한다.** FX 는 점수·판정·충돌·결과·검증 기록(proof)·서버 시간을 읽지도 쓰지도 않습니다.
> 게임 규칙이 결과를 정한 **뒤에** 호출되고, 꺼도 게임 진행과 기록은 한 글자도 달라지지 않습니다.

## 1. 구조

```
tools/game-lab/templates/common/src/fx/   ← 유일한 원본 (여기만 고칩니다)
  fx.js            관리자 + 외부 호출 API (createFx)
  fx-config.js     품질 단계(off/low/medium/high), 설정 저장, 파티클 프리셋, 타격 종류, 희귀도 색
  fx-pool.js       오브젝트 풀, 살아 있는 목록(swap-remove), FX 전용 시드 난수
  fx-particles.js  파티클 시스템 (Canvas 2D, 상한·화면 밖 생략·가산 합성)
  fx-screen.js     카메라 흔들림·화면 번쩍임(제한기)·비네트·화면 전환 + 렌더 전용 시계(히트스톱/슬로모션)
  fx-combat.js     타격·치명타·데미지 숫자·넉백·처치·보스 격파·승리·레벨업·아이템 드롭·보상 팝업
apps/game-lab/<게임>/src/fx/              ← 생성된 복사본 (직접 고치지 않음, 파일 첫 줄에 GENERATED 표시)
apps/game-lab/<게임>/src/game-fx.js       ← 게임별 연결 코드 (초기화·설정·이벤트 → 효과)
tools/game-lab/sync-fx.mjs                ← 원본 → 각 게임 복사, --check 로 불일치 검사(CI)
tools/game-lab/fx-tests/fx.test.mjs       ← 엔진 단위 테스트 17개
tools/game-lab/fx-preview/index.html      ← 효과 미리보기·스트레스 테스트 화면
```

- **그리는 방식:** 화면 전체를 덮는 투명 `<canvas>` 한 장(`pointer-events: none`)에 그립니다. 그래서 Canvas 게임(BEAT LAB, TURBO LAP, RIFTWARD),
  DOM 게임(ARENA TACTICS, HEARTHVALE, ROGUE LEGENDS), Three.js 게임(SURVIVAL WORLD)이 같은 코드를 씁니다. 게임 좌표는 게임마다 주는
  `toScreen(p)` 로 화면 좌표로 바뀝니다(Three.js 는 카메라 투영).
- **흔들림:** 게임이 넘겨 준 요소(경기장·보드)에만 CSS transform 을 줍니다. HUD·버튼은 흔들지 않습니다. trauma² 방식(겹치면 더하지 않고 큰 값).
- **히트스톱·슬로모션:** FX 전용 시계만 멈추거나 느리게 합니다. 게임의 시뮬레이션 틱, 입력, 판정, 서버 시간은 그대로입니다.
  `fx.timeScale` 은 게임이 원하면 **장식용 애니메이션에만** 쓸 수 있게 열어 둔 값입니다(현재 어느 게임도 규칙에 쓰지 않음).
  리듬 게임(BEAT LAB)과 레이싱(TURBO LAP), 생활 시뮬(HEARTHVALE)은 `timeFx: false` 로 아예 끕니다.
- **난수:** FX 는 자체 시드 난수(xorshift)만 씁니다. `Math.random` 도, 게임의 난수도 건드리지 않습니다(테스트로 확인).
- **새 게임:** `node tools/game-lab/new-game.mjs` 가 `templates/common` 을 복사하므로 새 게임에도 `src/fx/` 가 같이 들어갑니다.

## 2. 사용법

```js
import { createFx } from './fx/fx.js';
const fx = createFx({
  game: 'my-game',
  shake: boardElement,                         // 흔들 요소(HUD 제외)
  toScreen: (p) => ({ x: rect.left + p.x * cell, y: rect.top + p.y * cell }),   // 게임 좌표 → 화면 px
  timeFx: true,                                 // 리듬 게임은 false
});

fx.hit(target, { type: 'critical', damage: 42 });   // target: DOM 요소 · {x,y} 게임 좌표 · {x,y,space:'client'}
fx.shake({ intensity: 0.5, duration: 180 });
fx.explosion(position, { type: 'fire' });
fx.damageNumber(position, 42, { critical: true });
fx.freeze({ duration: 80 });                     // 히트스톱 (최대 200ms)
fx.death(target, { type: 'enemy' });             // type: 'boss' → 보스 격파 연출
```

| 분류 | API |
|---|---|
| 전투 | `hit(t,{type,damage,knockback,key})` · `critical(t)` · `impact(p)` · `damageNumber(p,n,{critical,heal})` · `hitFlash(t)` · `knockback(t,{dx,dy})` · `freeze({duration})` |
| 화면 | `shake({intensity,duration})` · `flash({color,alpha,duration})` · `slowmo({scale,duration})` · `vignette({level})` · `vignettePulse({level,duration,color})` · `shockwave(p,{radius})` · `transition({type:'fade'|'wipe'|'iris',onMid})` |
| 파티클 | `fire` `ice` `smoke` `spark` `explosion(p,{type})` `energy` `healing` `poison` `lightning(p,{to})` `dust` + `burst(이름 또는 프리셋 객체, p)` |
| 처치·보상 | `death(t,{type})` · `bossDefeat(p)` · `victory({text})` · `levelUp(p)` · `itemDrop(p,{rarity})` · `reward('+50 PP',{pos})` |
| 제어 | `setEnabled` `setQuality('auto'|'high'|'medium'|'low'|'minimal'|'off')` `setShake(0~1)` `setFlash` `setAutoDegrade` `cycleQuality()` `pause` `resume` `clear` `destroy` `stats()` |
| Canvas 게임 스프라이트 | `hit(pos,{key:'enemy-3'})` 후 그릴 때 `fx.mark('enemy-3')` → `{flash, ox, oy}` 를 읽어 직접 밝게·밀려 보이게 그림 |

`reward()` 의 숫자는 장식입니다. 금액은 반드시 게임·서버가 정한 값을 넘겨야 하고, FX 가 계산하거나 지급하지 않습니다.

## 3. 품질·설정·저사양

| 단계 | 파티클 상한 | 개수 배율 | 해상도(DPR) | 흔들림 | 번쩍임 | 비네트·충격파·광채 |
|---|---|---|---|---|---|---|
| off | 0 | — | — | 끔 | 끔 | 끔 |
| minimal | 40 | 0.2 | 1 | 끔 | 끔 | 끔 |
| low | 140 | 0.4 | 1 | 0.6 | 켬 | 끔 |
| medium | 380 | 0.7 | 1.5 | 0.85 | 켬 | 켬 |
| high | 800 | 1 | 2 | 1 | 켬 | 켬 |

- 기본값 `auto`: 데스크톱은 high, 휴대폰(굵은 포인터·작은 화면)은 medium 에서 시작. 프레임이 1.5초 넘게 약 42fps 아래면 한 단계 내리고,
  6초 넘게 56fps 이상이면 상한까지 다시 올립니다(자동으로 minimal 까지 내려갈 수 있음)(파티클이 20개 이상일 때만 판단).
- 설정은 같은 사이트의 모든 게임이 공유합니다(`localStorage['bitpark.fx']`). 주소에 `?fx=off|minimal|low|medium|high|auto` 로 덮어쓸 수 있습니다.
- 시스템의 "동작 줄이기"(prefers-reduced-motion)면 흔들림 0, 화면 번쩍임 끔이 기본입니다.
- **번쩍임 제한:** 1초 안에 전체 화면 번쩍임은 3번까지, 그 뒤는 밝기 32% 로 낮춥니다(광과민 보호).
- 각 게임에서 **V 키**로 품질을 돌려 볼 수 있습니다(auto → high → medium → low → minimal → off). 게임 진행 중에는 BEAT LAB·TURBO LAP 처럼 키를 쓰는
  게임은 시작 화면/결과 화면에서만 받습니다.
- 메모리: 파티클은 풀에서 재사용(상한 2000개), 효과가 없으면 rAF 루프가 멈추고 캔버스를 비웁니다. 탭이 가려지면 전부 정리,
  `destroy()` 는 캔버스·이벤트를 지우고 흔든 요소의 transform 을 원래대로 돌려 놓습니다.

## 4. 게임별 연결 (점수·판정 코드 무변경)

| 게임 | 렌더러 | 연결 방식 | 효과 | 시간 효과 |
|---|---|---|---|---|
| RIFTWARD | Canvas 2D | `tick()` 전후로 적 HP·이벤트 비교 | 탑 사격(화살 불꽃·대포 폭발·서리), 적 피해 숫자, 처치, 보스 격파, 누수 시 붉은 비네트+흔들림, 웨이브 클리어 팝업, 승리 | 켬 |
| ARENA TACTICS | DOM | 명령 전후 유닛 HP 비교 | 타격·처치·치료. 적 턴은 게임 자체 `.dmg.pop` 숫자가 있어 **파티클만** 추가 | 켬 |
| ROGUE LEGENDS | DOM | `S.combat.fx` 읽기 | 게임 자체 `.float` 데미지 숫자 유지(중복 숫자 없음) + 타격·화상·부패 파티클, 처치, 보스 격파, 큰 피해 시 비네트 | 켬 |
| BEAT LAB | Canvas 2D | `session.last` 변화 | 판정별 색 불꽃, PERFECT 충격파, MISS 비네트, 50콤보 표시, S/A 랭크 축하 | **끔** (리듬 판정 보호, 흔들림 없음) |
| TURBO LAP | Canvas 2D (회전 카메라) | 프레임마다 내 차 상태 읽기 | 드리프트 불꽃(단계별 색), 부스트 점화, GO!, 랩 표시, 3위 안 완주 축하 | **끔** |
| HEARTHVALE | DOM | 행동 전후 비교 | 갈기 흙먼지, 심기 새싹, 물 주기 물방울, 수확 반짝임, 판매 `+nG`(실제 증가분), 하트, 하루 넘김 페이드 | **끔** (흔들림 없음) |
| SURVIVAL WORLD | Three.js | `gather/attack/craft/place` 반환값 + 프레임마다 내 HP | 채집 파편(나무·돌·덤불 색), 늑대 타격·처치, 설치 먼지, 제작, 피격 비네트 | 켬 |

## 5. Skills · 외부 라이브러리 조사 결과

### 설치된 Skills (robot-platform `.claude/skills/`)

| Skill | 출처 | 이번 작업에서 |
|---|---|---|
| **create-game-vfx** · **web-game-capture** · **web-game-qa** (새로 설치) | MengTo/Skills · eslamnegm010/web-game-skills, MIT, 폴더마다 `LICENSE`·`PROVENANCE.md` | VFX 명세·검증 체크리스트, 브라우저 스크린샷·휴대폰/태블릿 QA |
| **game-detail-bar** (새로 설치) | Xyloforge/claude-game-skills, MIT © 2026 Xyloforge, `PROVENANCE.md`·`LICENSE` 포함 | 엔진 무관 게임 감각 규칙: trauma 흔들림(더하지 않고 최대값), HUD 는 흔들지 않음, 히트스톱은 시뮬 시간만, 파티클 상한, 흔들림 슬라이더·번쩍임 줄이기 → 그대로 반영. `scripts/phone_perf.mjs` 는 검토(헤드리스 크롬 측정만) |
| impact-vfx · explosion-vfx · environment-vfx · muzzle-vfx · gunplay-feel · fps-performance 등 | 이 저장소(Unity FPS 용) | Unity 전용 — 웹 랩 게임에는 설계 참고만(품질 단계 개념 `VfxRules.cs`) |
| free-asset-pipeline | 이 저장소 | 이번 작업은 외부 에셋을 쓰지 않음(전부 코드로 그림) |

### 외부 저장소 평가

| 저장소 | 라이선스 | 스택 호환 | 판단 |
|---|---|---|---|
| MengTo/Skills | MIT | 문서(SKILL.md) — 호환 | **`create-game-vfx` 설치**(사용자 지시 명령 `npx skills add … --global` 로 전역 설치 + 같은 파일을 프로젝트 `.claude/skills/` 에 LICENSE·PROVENANCE 와 함께 복사). 규칙(효과마다 트리거·소유자·수명·상한·정리·reduced-motion 대안 명시, 풀·재사용·프레임당 할당 금지, 겹침·연타·일시정지·최저품질·터치 검증)은 엔진과 6절 시험에 반영 |
| eslamnegm010/web-game-skills | MIT | Node 22 + Chrome, 의존성 없음 — 호환 | **`web-game-capture`·`web-game-qa` 설치**(스크린샷·기기 에뮬레이션·스모크 QA). `web-game-portals` 는 외부 광고 SDK 를 넣어 PP 전용 경제와 충돌 → 설치 안 함. `game-code-review` 는 아이디어만 |
| zurelc/claudeskills | MIT | 일반 문서, 일부 React·옛 three | 설치 안 함. `threejs-webgl` 의 인스턴싱·dispose 항목만 참고 |
| Xyloforge/claude-game-skills | MIT | 엔진 무관 — 호환 | `game-detail-bar` 설치 |
| Unity-Technologies/VisualEffectGraph-Samples | Unity Companion License | Unity 전용 | 웹 게임에 쓸 수 없음 — 설치 안 함 |
| Unity-Technologies/VFXToolbox | Unity Companion License | Unity 전용 | 설치 안 함 |
| pixijs/particle-emitter | MIT | PixiJS 6~7 필요(랩 게임은 Pixi 없음) | 설치 안 함, 설정 스키마(수명·속도 범위·색 목록)만 참고 |
| pmndrs/postprocessing | Zlib | three ≥0.168 <0.188 (SURVIVAL WORLD r170 과 호환) | 공용 엔진에는 넣지 않음(Three.js 한 게임 전용). 블룸 등이 필요해지면 SURVIVAL WORLD 에만 별도 검토 |

외부 코드는 한 줄도 복사하지 않았습니다(규칙·수치 아이디어만). 외부 에셋도 쓰지 않았습니다.

## 6. 테스트·측정 결과

모두 이 클라우드 컨테이너에서 **실제로 실행한 값**입니다(헤드리스 Chromium + Playwright, 2026-12-04). 실제 휴대폰에서는 재지 않았습니다.
"휴대폰" 행은 390×844 / 844×390 터치 에뮬레이션 + CPU 4배 감속입니다.

### 6.1 단위 테스트

`node --test tools/game-lab/fx-tests/*.test.mjs` → **18/18 통과**(MINIMAL 단계 추가 후). 7개 게임 규칙 테스트(`apps/game-lab/*/tests`)도 FX 연결 후 전부 통과.
`node tools/game-lab/sync-fx.mjs --check` → 7개 게임 사본이 템플릿과 같음. CI(`.github/workflows/game-lab.yml`)가 세 가지를 모두 돌립니다.

### 6.2 7개 게임 실제 플레이 측정 (`fxgames.cjs`, 게임마다 자동 입력으로 약 20초 플레이)

| 게임 | 데스크톱 high | 휴대폰 세로 (medium) | 휴대폰 가로 (medium) | 휴대폰 가로 FX off | low | off | 최대 파티클 (high/med/low) | 오류 |
|---|---|---|---|---|---|---|---|---|
| RIFTWARD | 60fps | 60 | **30** | 60 (p95 33ms) | 60 | 60 | 74 / 52 / 30 | 0 |
| ARENA TACTICS | 60 | 60 | 60 | 60 | 60 | 60 | 163 / 114 / 66 | 0 |
| HEARTHVALE | 60 | 60 | 60 | 60 | 60 | 60 | 28 / 23 / 11 | 0 |
| ROGUE LEGENDS | 60 | 60 | 60 | 60 | 60 | 60 | 39 / 29 / 15 | 0 |
| BEAT LAB | 60 | 60 | 60 | 60 | 60 | 60 | 12 / 9 / 4 | 0 |
| TURBO LAP | 60 | 60 | 60 | 60 | 60 | 60 | 1 / 14 / 1 | 0 |
| SURVIVAL WORLD | **20** | **12** | **12** | **12** | 20 | **20** | 28 / 31 / 12 | 0 |

- 모든 행에서 상한 초과로 버린 파티클 0, 페이지 오류 0, 힙 1.5~3.1MB(SURVIVAL WORLD 7~13MB — 게임 자체 Three.js).
- **SURVIVAL WORLD 20fps 는 FX 와 무관**: FX 를 끈(off) 행도 20fps 입니다. 이 컨테이너에는 GPU 가 없어 WebGL 을 소프트웨어로 그리기 때문입니다.
  실제 GPU 에서의 fps 는 아직 재지 않았습니다.
- **RIFTWARD 휴대폰 가로 30fps**: 첫 측정에서는 FX off 도 30fps 였고, 재측정에서는 off 가 60fps(p95 33ms)로 나왔습니다. 두 번 모두 FX 켠 쪽이 30fps 이므로
  4배 감속 휴대폰 가로 화면에서는 **FX 비용이 있을 수 있습니다**. 자동 품질 낮춤은 파티클 20개 이상일 때만 판단하는데 이 게임은 최대 52개라
  한 단계(low)까지 내려가지 않았습니다. 후속: 실제 휴대폰에서 확인 후 필요하면 휴대폰 시작 단계를 low 로.

### 6.3 미리보기 페이지 스트레스 (`tools/game-lab/fx-preview/`, `fxstress.cjs`)

| 시험 | 데스크톱 high: 프레임 중앙값 / 최악, 최대 파티클 | 휴대폰 auto(4배 감속) | 데스크톱 low |
|---|---|---|---|
| 연타 30회 | 16.7 / 16.8 ms, 112 | 16.7 / **66.5**, 94 | 16.7 / 16.8, 53 |
| 동시 처치 60 | 16.7 / 16.8, **800(상한)** | 16.7 / 16.8, **380(상한)** | 16.7 / 16.8, **140(상한)** |
| 파티클 중첩(모든 프리셋×4) | 16.7 / 16.8, 800 | 16.7 / 16.8, 380 | 16.7 / 16.8, 140 |
| 연쇄 폭발 12 | 16.7 / 16.8, 314 | 16.7 / 16.8, 213 | 16.7 / 16.8, 118 |
| 화면 전환 중 효과 | 16.7 / 16.8, 171 | 16.7 / 16.8, 126 | 16.7 / 16.8, 69 |
| 보스 격파 3연속 | 16.7 / 16.8, 296 | 16.7 / 16.8, 203 | 16.7 / 16.8, 106 |
| 번쩍임 10연속 | 16.7 / 16.8 | 16.7 / 16.8 | 16.7 / 33.3 |

- 상한은 단계별로 정확히 지켜졌고(800/380/140) 넘친 만큼 `dropped` 로 셌습니다. 각 시험 4초 뒤 남은 효과 작업(tasks) 0.
- 일시정지: 파티클 0·작업 0·루프 정지, 일시정지 중 `burst()` 는 0개 생성, 재개 후 정상 생성.
- 번쩍임 제한(1초 3회 후 32%)은 단위 테스트로 검증했습니다. 브라우저에서는 오류 없음만 확인했고 밝기를 화면에서 재지는 않았습니다.

### 6.4 장시간 메모리 (120초 연속 혼합 효과, 50ms 마다 타격·10회마다 처치·폭발·보스·승리·전환)

- 효과 프레임 60fps 유지, 힙 1.3 → 1.6~2.3MB 사이에서 오르내림(증가 추세 없음), 풀 생성 수 781 에서 멈춤(재사용).
- 멈춘 뒤 5초: 파티클 0 · 사용 중 0 · 작업 0 · 애니메이션 0 · 루프 정지. `destroy()` 뒤 오버레이 캔버스 0개, 흔든 요소 transform 원상복구. 오류 0.
- 이 측정으로 **버그 1개를 찾아 고쳤습니다**: `fx.after()` 콜백이 프레임 안에서 효과를 만들면 rAF 루프가 하나 더 생겨 효과 fps 가 6240 까지
  올라가던 문제(`raf = -1` 표시로 수정, 커밋 9619663). 위 숫자는 수정 후 값입니다.

### 6.5 확인하지 못한 것

- 실제 휴대폰·태블릿, 실제 GPU 의 SURVIVAL WORLD, 소리(효과는 소리를 내지 않음 — 게임 자체 소리 그대로), 사람이 직접 하는 플레이 감각.
