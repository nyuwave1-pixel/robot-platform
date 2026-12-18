/**
 * 비트파크 포털 연동 (포털이 게임을 iframe 으로 띄울 때).
 * apps/mediderma-lounge/src/platform/bitpark.ts 와 같은 메시지 규격을 쓴다 (docs/ETERNAL_WORLD_API.md).
 *  - 게임 → 포털: game_ready, game_event, game_result (RP 는 포털이 상한 · 하루 1회를 다시 확인한다)
 *  - 포털 → 게임: portal_session { token } — 비트파크 서버가 발급한 게임 로그인 토큰 (포털 쪽 구현이 필요하다)
 * 게임 보상(GP · 골드 · 아이템)은 이 메시지와 관계없이 게임 서버가 정산한다.
 */
export const BITPARK_GAME_ID = "eternal-world";
export const BITPARK_ORIGINS = ["https://airobotphysical.com", "https://www.airobotphysical.com", "https://airobotphysical.web.app", "https://bitpark.airobotphysical.com"];
export const BITPARK_RP = 40;

export function bitparkOrigin(): string | null {
  try {
    if (window.parent === window) return null;
    const anc = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
    const parent = anc && anc.length ? anc[0] : document.referrer ? new URL(document.referrer).origin : "";
    return BITPARK_ORIGINS.includes(parent) ? parent : null;
  } catch {
    return null;
  }
}

let lastReport = 0;
export function reportToBitpark(score: number, event: string) {
  const origin = bitparkOrigin();
  if (!origin || score <= 0) return;
  const now = Date.now();
  if (now - lastReport < 60_000) return; // 1분에 한 번까지
  lastReport = now;
  try {
    window.parent.postMessage({ type: "game_event", game: BITPARK_GAME_ID, event, score: Math.floor(score) }, origin);
    window.parent.postMessage({ type: "game_result", game: BITPARK_GAME_ID, score: Math.floor(score), rp: BITPARK_RP }, origin);
  } catch { /* 부모 창이 닫힘 */ }
}

/** 포털이 로그인 토큰을 보내 주면 onToken 으로 넘긴다 */
export function initBitpark(onToken: (token: string) => void) {
  const origin = bitparkOrigin();
  if (!origin) return false;
  window.addEventListener("message", (e) => {
    if (e.origin !== origin || e.source !== window.parent) return;
    const d = e.data as Record<string, unknown> | null;
    if (d && d.game === BITPARK_GAME_ID && d.type === "portal_session" && typeof d.token === "string" && d.token.length < 4096) onToken(d.token);
  });
  try { window.parent.postMessage({ type: "game_ready", game: BITPARK_GAME_ID }, origin); } catch { /* 무시 */ }
  return true;
}
