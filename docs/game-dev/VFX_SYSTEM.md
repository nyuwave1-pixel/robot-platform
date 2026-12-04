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
| 제어 | `setEnabled` `setQuality('auto'|'high'|'medium'|'low'|'off')` `setShake(0~1)` `setFlash` `setAutoDegrade` `cycleQuality()` `pause` `resume` `clear` `destroy` `stats()` |
| Canvas 게임 스프라이트 | `hit(pos,{key:'enemy-3'})` 후 그릴 때 `fx.mark('enemy-3')` → `{flash, ox, oy}` 를 읽어 직접 밝게·밀려 보이게 그림 |

`reward()` 의 숫자는 장식입니다. 금액은 반드시 게임·서버가 정한 값을 넘겨야 하고, FX 가 계산하거나 지급하지 않습니다.

## 3. 품질·설정·저사양

| 단계 | 파티클 상한 | 개수 배율 | 해상도(DPR) | 흔들림 | 번쩍임 | 비네트·충격파·광채 |
|---|---|---|---|---|---|---|
| off | 0 | — | — | 끔 | 끔 | 끔 |
| low | 140 | 0.4 | 1 | 0.6 | 켬 | 끔 |
| medium | 380 | 0.7 | 1.5 | 0.85 | 켬 | 켬 |
| high | 800 | 1 | 2 | 1 | 켬 | 켬 |

- 기본값 `auto`: 데스크톱은 high, 휴대폰(굵은 포인터·작은 화면)은 medium 에서 시작. 프레임이 1.5초 넘게 약 42fps 아래면 한 단계 내리고,
  6초 넘게 56fps 이상이면 상한까지 다시 올립니다(파티클이 20개 이상일 때만 판단).
- 설정은 같은 사이트의 모든 게임이 공유합니다(`localStorage['bitpark.fx']`). 주소에 `?fx=off|low|medium|high|auto` 로 덮어쓸 수 있습니다.
- 시스템의 "동작 줄이기"(prefers-reduced-motion)면 흔들림 0, 화면 번쩍임 끔이 기본입니다.
- **번쩍임 제한:** 1초 안에 전체 화면 번쩍임은 3번까지, 그 뒤는 밝기 32% 로 낮춥니다(광과민 보호).
- 각 게임에서 **V 키**로 품질을 돌려 볼 수 있습니다(auto → high → medium → low → off). 게임 진행 중에는 BEAT LAB·TURBO LAP 처럼 키를 쓰는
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
| **game-detail-bar** (새로 설치) | Xyloforge/claude-game-skills, MIT © 2026 Xyloforge, `PROVENANCE.md`·`LICENSE` 포함 | 엔진 무관 게임 감각 규칙: trauma 흔들림(더하지 않고 최대값), HUD 는 흔들지 않음, 히트스톱은 시뮬 시간만, 파티클 상한, 흔들림 슬라이더·번쩍임 줄이기 → 그대로 반영. `scripts/phone_perf.mjs` 는 검토(헤드리스 크롬 측정만) |
| impact-vfx · explosion-vfx · environment-vfx · muzzle-vfx · gunplay-feel · fps-performance 등 | 이 저장소(Unity FPS 용) | Unity 전용 — 웹 랩 게임에는 설계 참고만(품질 단계 개념 `VfxRules.cs`) |
| free-asset-pipeline | 이 저장소 | 이번 작업은 외부 에셋을 쓰지 않음(전부 코드로 그림) |

### 외부 저장소 평가

| 저장소 | 라이선스 | 스택 호환 | 판단 |
|---|---|---|---|
| mengto/skills | MIT | 문서(SKILL.md) — 호환 | `create-game-vfx`(풀·상한·정리·reduced motion·겹침/일시정지/저품질 테스트), `lightning-energy-skill-vfx`(번쩍임 1초 3회 후 32%) 규칙만 참고. 설치 안 함(246개 중 해당 2개, 규칙은 코드에 반영) |
| Xyloforge/claude-game-skills | MIT | 엔진 무관 — 호환 | `game-detail-bar` 설치 |
| Unity-Technologies/VisualEffectGraph-Samples | Unity Companion License | Unity 전용 | 웹 게임에 쓸 수 없음 — 설치 안 함 |
| Unity-Technologies/VFXToolbox | Unity Companion License | Unity 전용 | 설치 안 함 |
| pixijs/particle-emitter | MIT | PixiJS 6~7 필요(랩 게임은 Pixi 없음) | 설치 안 함, 설정 스키마(수명·속도 범위·색 목록)만 참고 |
| pmndrs/postprocessing | Zlib | three ≥0.168 <0.188 (SURVIVAL WORLD r170 과 호환) | 공용 엔진에는 넣지 않음(Three.js 한 게임 전용). 블룸 등이 필요해지면 SURVIVAL WORLD 에만 별도 검토 |

외부 코드는 한 줄도 복사하지 않았습니다(규칙·수치 아이디어만). 외부 에셋도 쓰지 않았습니다.

## 6. 테스트·측정 결과

측정 결과는 아래 "측정 기록" 절에 실제 실행한 값만 적습니다.
