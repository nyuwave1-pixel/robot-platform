# 캐릭터 표준

수치의 원본은 `tools/asset-library/profiles.json`입니다. 여기 표를 바꾸려면 그 파일을 바꾸세요(라이브러리 검사·Unity 패키지가 같은 파일을 읽음).

| 프로필 | 리그 | 키(m) | 필수 애니메이션 | 삼각형 PC / 모바일 / 웹 | 텍스처 PC / 모바일 / 웹 |
|---|---|---|---|---|---|
| mmorpg | Humanoid | 1.6–2.0 | Idle, Walk, Run, Attack, Skill, Hit, Death, Jump, Victory | 30,000 / 12,000 / 15,000 | 2048 / 1024 / 1024 |
| fps | Humanoid | 1.7–1.95 | Idle, Walk, Run, Fire, Aim, Reload, Hit, Death (+선택: Recoil, WeaponSwitch, Crouch, Prone, Crawl) | 40,000 / 15,000 / 20,000 | 2048 / 1024 / 1024 |
| casual | Generic | 0.5–1.8 | Idle, Move, Jump, Celebrate, Emote | 8,000 / 4,000 / 5,000 | 1024 / 512 / 512 |
| idle | Generic | 0.3–3.0 | Idle, Attack, Hit, Death (+선택: Skill, Victory, Walk) | 10,000 / 5,000 / 6,000 | 1024 / 512 / 512 |

## 규칙

- 단위 미터, Y-up(Unity), 앞은 +Z, 피벗은 발 사이 바닥.
- 뼈 75개·정점당 영향 4개 이하. Humanoid는 Mixamo/Rigify 이름이면 자동 매핑.
- 클립 이름은 별칭으로도 인정(예: `sprint`→Run, `cheer`→Victory) — `clipAliases`.
- 재질 3개 이하 권장, 텍스처는 PBR(BaseColor, Normal, ORM).
- 한 플랫폼이라도 예산 안이면 통과, 모든 플랫폼 초과면 승인 차단.

## 아바타 장비 소켓 (제안)

`Head, Face, Back, HandR, HandL, Hips` — 장비 모델은 같은 피벗 규칙으로 만들고 소켓 이름에 붙입니다. 소유·장착 확인은 서버가 합니다([AVATAR_ECONOMY_DESIGN.md](AVATAR_ECONOMY_DESIGN.md)).
