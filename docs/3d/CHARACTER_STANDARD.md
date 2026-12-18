# 캐릭터 표준

| 항목 | 기준 |
|---|---|
| 단위·방향 | 1 unit = 1 m, 위 +Y(glTF)/+Z(Blender), 정면 -Y(Blender) → 내보내기에서 축 변환 |
| 피벗 | 발 사이 바닥 중앙(0,0,0) |
| 키 | 사람형 1.8 m 기준(`--height 1.8`), 캐주얼 캐릭터는 게임이 정한 값 |
| 리그 | 사람형은 Humanoid(엉덩이·척추·가슴·목·머리·양팔 3마디·양다리 3마디 필수). 동물·몬스터는 Generic |
| 정점 영향 | 최대 4본 |
| 본 수 | casual·idle 40, mmorpg·fps 75 이하 |
| 키 범위 | 프로필 `heightM` (mmorpg 1.6–2.0, fps 1.7–1.95, casual 0.3–2.5, idle 0.3–3.0). 벗어나면 가공 문제로 막음 |
| 동작 이름 | Idle, Walk, Run, Move, Jump, Attack, Skill, Hit, Death, Victory, Celebrate, Emote, Fire, Reload. 다른 이름은 `profiles.json` 의 `clipAliases` 로 매핑 |
| 재질 | PBR(Base Color, Normal, ORM). 캐릭터 1~2개 재질 |
| LOD | 프로필 LOD 수(2~3), LOD1은 약 50%, LOD2는 약 25% |
| 동작 출처 | 직접 제작, CC0 라이브러리(Quaternius UAL 등), Mixamo(PC에서 받고 재배포 금지 조건 확인), Tripo 리타깃(유료 API일 때) |

리그가 없는 생성 캐릭터(SoldierHF 7종처럼)는 `rigid` 로 등록하고, 게임 코드가 포즈를 만듭니다.
