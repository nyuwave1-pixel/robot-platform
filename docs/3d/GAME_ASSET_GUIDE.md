# 게임 장르별 에셋 가이드

엔진은 바꾸지 않습니다. 웹 게임은 Three.js(GLB), Unity 게임은 FBX를 씁니다. 둘 다 같은 가공 결과에서 나옵니다.

| 장르 | 프로필 | 형식 | 특징 |
|---|---|---|---|
| 퍼즐·캐주얼(TEAM UP 등) | casual | GLB(웹) | 귀여운 저폴리, 512 텍스처, Generic 리그 6동작 정도. 화면에 2~4명 |
| 방치형·자동전투 | idle | GLB/FBX | 한 화면 수십 개체 → 6,000 삼각형, 재질 1개, 인스턴싱 전제 |
| MMORPG | mmorpg | FBX(Unity) | Humanoid 필수(동작 공유), 무기 소켓, 9동작 |
| FPS(SPECIAL SOLDIER) | fps | GLB(웹)/FBX(Unity) | 3인칭 병사 30,000, 무기 12,000, Fire·Reload |
| 포털 아바타·아이템 | casual | GLB | 상점 미리보기는 model-viewer 또는 three. 소유는 서버(Supabase) 판정 — 아래 참고 |

## 포털 3D 아바타·아이템 (설계, 미구현)

- 3D 파일(에셋)과 소유권(아이템)을 분리합니다: 라이브러리 ID는 어떤 모델인지, `shop_items`/`inventory` 는 누가 가졌는지.
- 구매는 기존 `shop_buy` → `_wallet_apply` → `wallet_ledger`(멱등 키) 그대로. 새 원장을 만들지 않습니다.
- 장착은 서버 RPC(`equip_item`)가 소유를 확인한 뒤에만 반영. 클라이언트가 보낸 에셋 ID를 믿지 않습니다.
- 유료 판매는 PP(포털 포인트)로만, 외형·비랭크 효과만(`docs/game-dev/PORTAL_ECONOMY.md`). 현금화·암호화폐는 별도 법률 검토 전에는 하지 않습니다.
- DB 변경(예: `shop_items.asset_id`, `profiles.avatar3d`)은 운영 DB라 사용자 승인 후 마이그레이션으로만.
