# 3D 아바타 · 경제 연동 설계 (Phase 8, 9) — 제안서

**상태: 제안만. 포털 DB·RPC·게임 코드는 바꾸지 않았습니다.** 적용하려면 사용자 승인, 백업, 회귀 테스트가 먼저입니다.

## 원칙

- **3D 에셋 ≠ 아이템 소유.** 에셋(BP ID)은 "모양"이고, 소유는 포털의 기존 `inventory`가 정합니다. 한 아이템이 3D 모델 하나를 가리킬 뿐입니다.
- 포인트는 기존 그대로: `wallet_ledger`(추가 전용) + `_wallet_apply`(유일한 잔액 변경) + `shop_buy` + `equip_item`. 새 화폐·새 원장을 만들지 않습니다.
- 소유·장착 확인은 서버(Supabase RPC, SECURITY DEFINER)가 합니다. 게임 클라이언트가 보낸 "장착했다"는 믿지 않습니다.
- **현금화·가상자산 연계는 하지 않습니다.** 별도의 법률·결제·AML·서비스 정책 검토 후에만 논의합니다.

## 제안하는 최소 변경 (미적용)

1. `shop_items`에 `kind = 'avatar3d'` 상품을 추가하고 `meta`에 `{ "asset_id": "BP-CHR-000123", "slot": "Head" }`. 승인된 에셋만(카탈로그에 있는 ID).
2. 구매·장착은 기존 `shop_buy` / `equip_item` 그대로.
3. 읽기 전용 RPC `avatar3d_loadout(user_id)` → `[{slot, asset_id}]` (장착된 것만, 서버가 인벤토리와 대조).
4. SDK `getPlayer`에 `avatar3d` 필드를 더해 게임이 받게 함 — 게임은 BP ID로 GLB/번들을 불러와 표시만.
5. 관리자 화면: 기존 `/admin.html`에 "3D 에셋" 탭 — 카탈로그 조회와 상품 연결만, 모든 쓰기는 `audit_log`.

## 확인해야 할 것

- `trophy3d`·`profiles.showcase`가 운영 DB에만 있고 마이그레이션에 없음 — 먼저 마이그레이션으로 정리해야 위 변경을 안전하게 쌓을 수 있습니다.
- 랭크 게임에는 능력치 없는 외형만(기존 `PORTAL_ECONOMY.md` 원칙).
