# 새 게임 3D 에셋 체크리스트 (10단계)

1. **게임 종류와 프로필 정하기** — mmorpg / fps / casual / idle / prop ([CHARACTER_STANDARD.md](CHARACTER_STANDARD.md)). 2D 게임이면 3D를 넣지 않습니다.
2. **라이브러리에서 먼저 찾기** — `node tools/asset-library/cli.mjs search --category CHR --profile casual --approval approved`
3. **없으면 구하기** — 무료(CC0 우선) 또는 Tripo 유료 플랜. 출처·라이선스 근거 URL 확보 ([ASSET_LICENSE_POLICY.md](ASSET_LICENSE_POLICY.md))
4. **등록** — `cli.mjs add ... --games <게임id> --profile <프로필>` (게이트 통과 확인)
5. **Blender 처리** — `cli.mjs process <ID>`
6. **차단 사유 해결** — `cli.mjs show <ID>`: 클립·키·예산·미리보기
7. **사람 승인 요청** — 뷰어(`node tools/asset-library/viewer/serve.mjs`)로 확인 후 담당자가 `approve --by`
8. **게임에 넣기** — Unity: `BITPARK ▸ Asset Manager` → Setup → Optimize / 웹: `catalog.json`의 GLB
9. **성능·실행 확인** — PC·모바일·웹 기준([PERFORMANCE_STANDARD.md](PERFORMANCE_STANDARD.md)), 실제 게임에서 스크린샷
10. **크레딧·기록** — `cli.mjs catalog --all` 후 `CREDITS.txt`를 게임 크레딧에 반영, `STUDIO_HUB.md` 갱신, 커밋
