# 장르 게임 랩 — 하부 섹션 목록

이 파일은 `node tools/game-lab/new-game.mjs` 가 `apps/game-lab/*/game.json` 에서 만듭니다. 손으로 고치지 말고 각 게임의 `game.json` 을 고친 뒤 `--index` 로 다시 만드세요.
오픈소스 조사·라이선스 판정: [OPEN_SOURCE_CATALOG.md](OPEN_SOURCE_CATALOG.md) · 새 하부 섹션 만드는 법: [README.md](README.md)

| 게임 | 장르 | 상태 | 위치 | 한 줄 | 참고한 오픈소스 |
|---|---|---|---|---|---|
| BEAT LAB | rhythm | playable | `apps/game-lab/beat-lab` | 4레인 리듬 게임 — Web Audio 시계 동기화, EASY·NORMAL·HARD 판정 폭, 롱노트, 콤보·정확도·랭크, 리플레이 검증. | ppy/osu, Tonejs/Tone.js, 111116/webosu |
| TURBO LAP | racing | playable | `apps/game-lab/turbo-lap` | 탑다운 아케이드 레이싱 — 스플라인 서킷, 카트 물리, 드리프트 미니 터보, AI 3대와 3랩, 고정 스텝 리플레이 검증. | pmndrs/racing-game, pmndrs/cannon-es, Mugen87/yuka, supertuxkart/stk-code |
| HEARTHVALE | life-sim | playable | `apps/game-lab/hearthvale` | 오리지널 생활 시뮬레이션 — 28일 한 계절 동안 24칸 밭(작물 4종)을 가꾸고 마을 사람 3명과 친해지는 하루 계획 게임. 날씨·시세는 시드로 고정, 행동 기록 리플레이 검증, PP 아이템(꾸미기·자유 모드). | — |
| ROGUE LEGENDS | deckbuilder | playable | `apps/game-lab/rogue-legends` | 오리지널 덱빌딩 로그라이크 — 2막(각 13층)·영웅 2종·카드 44장·유물 10종·적 14종(보스 2), 한국어/English, 게임패드, 행동 기록 저장·리플레이 검증. | — |
| SURVIVAL WORLD | survival | prototype | `apps/game-lab/survival-world` | 오픈월드 생존·제작 기술 프로토타입 — 시드로 만드는 섬, 채집·제작·건축, 배고픔·갈증·체온, 낮밤, 밤의 늑대, 자동 저장. | mrdoob/three.js, CleverRaven/Cataclysm-DDA |
| ARENA TACTICS | tactics | playable | `apps/game-lab/arena-tactics` | 오리지널 턴제 분대 전술(PvE) — 8×8 격자에서 3인 분대로 AI 적과 싸우는 10개 임무(새 적 수리병 포함), 엄폐·고지, 확률 없는 결정적 전투, 행동 기록 리플레이 검증. | — |
| GEARHOP | platformer | playable | `apps/game-lab/gearhop` | 오리지널 2D 액션 플랫포머 — 태엽 로봇이 시계탑을 오릅니다. 8개 스테이지(톱니 3개·기준 시간), 정수 고정 스텝 물리(코요테 타임·점프 버퍼·가변 점프·벽 점프), 순찰 로봇 밟기·톱날·스프링·무너지는 블록·움직이는 대들보, 체크포인트, 고스트, 키보드·게임패드·터치, 입력 리플레이 검증. | — |
| RIFTWARD | tower-defense | playable | `apps/game-lab/riftward` | 오리지널 타워 디펜스 — 화살·서리·대포 탑(3단계 강화)으로 균열의 괴물 5종(보스 포함)을 막는 4개 맵 웨이브 방어. 결정적 시뮬레이션, 행동 기록 리플레이 검증, 마우스·터치, 한국어/영어. | — |
| STARFALL | shmup | playable | `apps/game-lab/starfall` | 오리지널 세로 슈팅 — 3개 스테이지·보스 3종(다단 페이즈), 그레이즈·폭탄·파워업, 아이템 회수선. 결정적 시뮬레이션(자체 sin/cos), 틱 입력 기록 리플레이 검증, 키보드·터치(끌어서 이동), 한국어/영어. | — |
| NIGHTBLOOM | survivor | playable | `apps/game-lab/nightbloom` | 오리지널 서바이버 액션 — 등불지기가 밤의 정원에서 몰려오는 생물을 버팁니다. 무기 5종·부적 5종(레벨업마다 3개 중 선택), 밤 3개·보스 3종(씨앗 탄막·분노·새벽 제한), 정예. 결정적 시뮬레이션(자체 sin/cos), 틱 입력 기록 리플레이 검증, 키보드·터치 스틱, 한국어/영어. | — |
| BRICKSTAR | breakout | playable | `apps/game-lab/brickstar` | 오리지널 벽돌깨기 — 패들로 공을 튕겨 우주 정거장의 블록을 부숩니다. 단단한 블록·금속·폭발 블록, 캡슐 6종(넓은 패들·멀티볼·느린 공·레이저·붙잡기·생명), 스테이지 10개. 고정 틱 결정론, 입력 기록 리플레이 검증, 키보드·끌기·탭, 한국어/영어. | — |
| LUMEN | puzzle | playable | `apps/game-lab/lumen` | 오리지널 레이저 퍼즐 — 거울·반거울·발사기를 눌러 돌려 빨강·초록·파랑 빛을 과녁에 보내고, 두 빛을 섞어 노랑·자홍·청록을 만듭니다. 색 문, 벽, 퍼즐 12개(풀이기가 잰 최소 횟수 = 파). 되돌리기, 탭 기록 리플레이 검증, 터치·키보드, 한국어/영어. | — |
| ORBIT GOLF | golf | playable | `apps/game-lab/orbit-golf` | 오리지널 우주 미니골프 — 떠 있는 코스 9홀에서 퍼팅. 행성 중력이 공을 휘고, 범퍼·모래·블랙홀(1타 벌점)·웜홀·움직이는 소행성. 끌어서 조준(궤적 미리보기 없음), 결정적 물리(240Hz, 자체 sin/cos), 샷 기록 리플레이 검증, 터치·키보드, 가로 화면 자동 회전, 한국어/영어. | — |
| PRISMINE | match3 | playable | `apps/game-lab/prismine` | 오리지널 매치-3 퍼즐 — 광부 로봇과 결정을 바꿔 3개 이상을 맞춥니다. 광선·폭탄·프리즘 특수 결정과 특수끼리 조합, 얼음·바위 장애물, 점수·색 모으기·얼음·바위 목표의 단계 12개(봇 40판으로 난이도 보정). 색과 모양을 함께 구분, 시드 결정론, 교환 기록 리플레이 검증, 끌기·두 번 누르기·키보드, 한국어/영어. | — |
| VOLTHOP | platformer | playable | `apps/game-lab/volthop` | 오리지널 정밀 플랫포머 — 번개 로봇이 달리기·높이 조절 점프·벽 점프·대시·스프링·무너지는 다리로 가시와 구덩이를 넘어 에너지 코어를 모으고 문에 들어갑니다. 방 10개(모두 탐색기로 코어 전부 풀이 확인), 코요테 타임·점프 버퍼, 고정 틱 결정론, 입력 기록 리플레이 검증, 키보드·화면 버튼, 한국어/영어. | — |
| CORE VAULT | dungeon-crawler | playable | `apps/game-lab/core-vault` | 1인칭 던전 잠입 — 시드로 만든 5개 층에서 비트 코어를 모두 모아 게이트로 탈출. 해골 파수꾼(시야 추적)과 펄스 기절, 하트 3개, 미니맵, 휴대폰 터치 조작. | patch.gg creamy/dungeon-crawler (Patch 'Dungeons' block), majidmanzarpour/threejs-procedural-dungeon (Dungeon Forge), mrdoob/three.js |
| HARBOR REEL | fishing | playable | `apps/game-lab/harbor-reel` | 버튼 하나로 하는 항구 낚시 — 누르고 떼서 던지고, 찌가 잠기면 채고, 줄 장력을 초록 칸에 두고 감아 올리기. 새벽 부두·한낮 산호초·해질녘 만·먼바다·밤 타폰 5개 스테이지, 18종 어종, 제한 시간 안에 목표 코인. 고정 틱 결정론, 입력 기록 리플레이 검증, 휴대폰 터치. | patch.gg blendi/tidewater (Tidewater by Dan Greenheck) |
| SCRAP ARENA | brawler | playable | `apps/game-lab/scrap-arena` | 2D 픽셀 아레나 난투 — 총을 줍고 2단 점프·밟기로 시드 고정 봇을 상대로 먼저 3라운드 승리. 5개 스테이지(1:1, 1:2, 4인 난투), 키보드·마우스·휴대폰 터치 조작. | git.patch.gg/babbler/chickenz (Patch, commit 2953e019), Pixel Adventure 1 by Pixel Frog |
