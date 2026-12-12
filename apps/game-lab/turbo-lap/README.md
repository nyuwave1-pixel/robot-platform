# TURBO LAP

장르: **racing** · 만든 날: 2026-11-26 · 생성기: `tools/game-lab/new-game.mjs`

장르 게임 랩(`docs/game-dev/genres/`)의 하부 섹션입니다. 설치 없이 돌아가는 순수 ES 모듈 게임으로 시작합니다.

## 실행

```bash
cd apps/game-lab/turbo-lap
npx --yes serve . -l 5180        # 또는 python3 -m http.server 5180 — 브라우저에서 http://localhost:5180
node --test tests/*.test.mjs               # 게임 규칙 테스트 (설치 없음)
```

## 구조

| 경로 | 내용 |
|---|---|
| `src/core/` | 엔진 없는 게임 규칙(판정·물리·점수). 테스트는 여기만 봅니다. |
| `src/main.js` | 화면·입력·소리 — 브라우저 전용 |
| `tests/` | `node --test` 규칙 테스트 |
| `game.json` | 랩 목록·BIT PARK 피드가 읽는 메타데이터(상태를 여기서 바꿈) |
| `ASSET_LICENSES.md` | 들여온 에셋 대장 — 대장에 없는 파일은 커밋하지 않음 |
| `THIRD_PARTY.md` | 가져온 오픈소스 코드와 라이선스 고지 |

## 규칙 (요약)

- 오픈소스를 가져오기 전에 `docs/game-dev/genres/OPEN_SOURCE_CATALOG.md` 의 판정을 봅니다: **MIT·BSD·Zlib·Apache·CC0 만 코드 복사**(고지를 `THIRD_PARTY.md` 에), **GPL·AGPL 은 학습만**, NC·라이선스 없음은 읽기만.
- 에셋은 `free-asset-pipeline` 스킬 절차(라이선스 확인 → 대장 → 게임에서 확인).
- 상태 바꾸기: `game.json` 의 `status`(`prototype` → `playable` → `polished`) 후 `node tools/portal/export-bitpark-feed.mjs`.

## 트랙 3개 · 진행 · 미니맵 (0.5.0)

장르 벤치마크는 `BENCHMARK.md` 에 있습니다. 이번에 넣은 것:

- **트랙 선택**: 시작하면 트랙 카드 3장(서킷 → 하버 → 서밋)이 나옵니다. `←/→` 또는 `1–3` 으로 고르고 `Enter` 로 출발, 카드를 눌러도 됩니다. 경기 중 `T`/`Esc`(터치 `☰`)로 돌아옵니다.
- **진행**: 3위 안에 들면 다음 트랙이 열립니다. 1위 ★★★ · 2위 ★★ · 3위 ★. 별과 최고 기록은 트랙마다 저장됩니다(`localStorage` `turbo-lap.career`). 완주 뒤 `N` 으로 다음 트랙.
- **미니맵**(오른쪽 위)과 **역주행 경고**.
- 규칙은 `src/logic.js`(`careerSave`, `trackUnlocked`, `recordRace`, `mapFit`, `wrongWay`, `HARBOR`, `SUMMIT`), 트랙 목록은 `src/levels.js`.

확인 방법:

```bash
node --test tests/*.test.mjs      # career.test.mjs(진행·미니맵·역주행), verify-levels.test.mjs(세 트랙 리플레이 검증)
python3 -m http.server 5180       # http://localhost:5180/index.html  (터치 화면: ?touch=1, 영어: ?lang=en)
```

잠긴 트랙을 바로 보려면 브라우저 콘솔에서 `localStorage.setItem('turbo-lap.career', '{"stars":[1,1,0],"best":[null,null,null]}')` 후 새로 고침.
