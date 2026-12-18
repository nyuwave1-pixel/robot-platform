# BITPARK ETERNAL WORLD

비트파크 전용 방치형 브라우저 MMORPG. 서버 권한 오프라인 성장, GP/SP 분리 원장, 세일즈 퀘스트, 장비 강화(파괴 없음), 길드, 월드 보스, 던전, 펫(던전 보상 전용 · 유료 뽑기 없음), 전투 스킬(자동 발동), 아레나(비동기 PvP), 운영 화면 포함.

## 실행

```bash
cd apps/eternal-world
npm install
cp .env.example .env      # DATABASE_URL, ADMIN_KEYS 등 수정
npm run dev               # 서버 :3301 + 클라이언트 :3300
```
- 게임: http://localhost:3300
- 운영 화면: http://localhost:3300/#admin (ADMIN_KEYS 의 키 입력)

운영 빌드: `npm run build && npm start` (한 포트에서 API + 정적 파일 + WebSocket).

## 테스트

```bash
npm run typecheck
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/eternal_test npm test   # 테스트용 DB (스키마를 지우고 다시 만듦)
```

## 문서

[분석](docs/ETERNAL_WORLD_ANALYSIS.md) · [아키텍처](docs/ETERNAL_WORLD_ARCHITECTURE.md) · [DB](docs/ETERNAL_WORLD_DATABASE.md) · [API](docs/ETERNAL_WORLD_API.md) · [경제](docs/ETERNAL_WORLD_ECONOMY.md) · [보안](docs/ETERNAL_WORLD_SECURITY.md) · [로드맵](docs/ETERNAL_WORLD_ROADMAP.md) · [AI 도구 · 생성 에셋](docs/AI_TOOLS.md)

## 현재 상태 요약

- 실제 비트파크 로그인·주문 연동은 **포털 측 작업이 남아 있음** — 지금은 게스트 계정과 테스트 주문(`SALES_TEST_MODE`)으로 동작한다.
- 포인트 현금화·전환·양도, 유료 뽑기는 없다.
- 모든 코드·그래픽은 새로 작성했다 (외부 에셋 없음).
