import { create } from "zustand";
import { api, errText, session } from "./api";
import type { accountView, characterView, ClaimSummary } from "../../server/game";
import type { bossView } from "../../server/boss";
import type { Activity } from "../../shared/engine";
import { reportToBitpark } from "./platform";

export type AccountView = Awaited<ReturnType<typeof accountView>>;
export type CharacterView = Awaited<ReturnType<typeof characterView>>;
export type { ClaimSummary };
export type BossView = Awaited<ReturnType<typeof bossView>>;
export type ChatChannel = "zone" | "guild";
export interface NearbyPlayer { id: string; name: string; classId: string; level: number; doing: string }
export interface ChatLine { from: string; classId: string; text: string; at: number; channel?: ChatChannel }
export interface Meta { offlineCapHours: number; gpDailyCap: number; bitparkLogin: boolean; salesTestMode: boolean }

interface State {
  meta: Meta | null;
  me: AccountView | null;
  charId: string | null;
  ch: CharacterView | null;
  summary: ClaimSummary | null; // 보여 줄 정산 결과
  toast: { text: string; kind: "ok" | "err"; id: number } | null;
  busy: boolean;
  players: NearbyPlayer[];
  chat: ChatLine[];
  enhanceUid: string | null; // 강화 창에 띄운 장비
  boss: BossView | null;
}

export const useGame = create<State>(() => ({ meta: null, me: null, charId: null, ch: null, summary: null, toast: null, busy: false, players: [], chat: [], enhanceUid: null, boss: null }));

let toastId = 0;
export function toast(text: string, kind: "ok" | "err" = "ok") {
  const id = ++toastId;
  useGame.setState({ toast: { text, kind, id } });
  setTimeout(() => { if (useGame.getState().toast?.id === id) useGame.setState({ toast: null }); }, 2600);
}

/** API 호출 + 오류 안내 공통 처리 */
export async function act<T>(fn: () => Promise<T>, okText?: string): Promise<T | null> {
  try {
    useGame.setState({ busy: true });
    const r = await fn();
    if (okText) toast(okText);
    return r;
  } catch (e) {
    toast(errText(e), "err");
    if ((e as { status?: number }).status === 401) logout();
    return null;
  } finally {
    useGame.setState({ busy: false });
  }
}

export async function loadMe() {
  const me = await api<AccountView>("GET", "/me");
  useGame.setState({ me });
  return me;
}

export async function loadMeta() {
  useGame.setState({ meta: await api<Meta>("GET", "/meta") });
}

function applyCharacter(r: { character: CharacterView; summary?: ClaimSummary | null }, showSummary: boolean) {
  useGame.setState({ ch: r.character });
  const s = r.summary;
  if (s && showSummary) useGame.setState({ summary: s });
  if (s) {
    // 비트파크 포털에 플레이 기록 (보상 여부 · 횟수는 포털이 판단)
    reportToBitpark(s.kills + s.gathers, s.activity.type);
  }
}

export async function selectCharacter(id: string) {
  useGame.setState({ charId: id, ch: null });
  localStorage.setItem("ew-char", id);
  // 접속하면 먼저 정산 → 오프라인 보상 화면
  const r = await act(() => api("POST", `/characters/${id}/claim`));
  if (r) applyCharacter(r, true);
  joinPresence(id);
}

export async function claimNow(show = true) {
  const id = useGame.getState().charId;
  if (!id) return;
  try {
    const r = await api("POST", `/characters/${id}/claim`);
    applyCharacter(r, show && !!r.summary && (r.summary.levelsGained > 0 || r.summary.gear.length > 0 || r.summary.usedSec > 600));
    // 보스 피해를 반영했으면 공유 체력 · 처치 여부를 바로 다시 받는다
    if (r.summary?.bossDamage || r.summary?.bossKilled) loadBoss();
  } catch { /* 자동 정산 실패는 조용히 다음에 */ }
}

export async function setActivity(activity: Activity | null) {
  const id = useGame.getState().charId;
  if (!id) return;
  const r = await act(() => api("POST", `/characters/${id}/activity`, { activity }), activity ? "활동을 시작했습니다" : "휴식합니다");
  if (r) { applyCharacter(r, !!r.summary && r.summary.usedSec > 600); joinPresence(id); }
}

/** 캐릭터를 바꾸는 요청 공통 */
export async function charAction(path: string, body?: unknown, okText?: string) {
  const id = useGame.getState().charId;
  if (!id) return null;
  const r = await act(() => api("POST", `/characters/${id}${path}`, body), okText);
  if (r?.character) useGame.setState({ ch: r.character });
  return r;
}

export function logout() {
  session.clear();
  localStorage.removeItem("ew-char");
  ws?.close();
  useGame.setState({ me: null, charId: null, ch: null, summary: null, players: [], chat: [], enhanceUid: null, boss: null });
}

/** 캐릭터 상태만 다시 받기 (정산 없이) */
export async function refreshChar() {
  const id = useGame.getState().charId;
  if (!id) return;
  try { useGame.setState({ ch: (await api("GET", `/characters/${id}`)).character }); } catch { /* 다음에 */ }
}

export async function loadBoss() {
  const id = useGame.getState().charId;
  try { useGame.setState({ boss: await api<BossView>("GET", `/boss${id ? `?characterId=${id}` : ""}`) }); } catch { /* 다음에 */ }
}

// ───────── 실시간 접속 (같은 지역 플레이어 · 채팅) ─────────
let ws: WebSocket | null = null;
let wsChar: string | null = null;
export function joinPresence(charId: string) {
  wsChar = charId;
  if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify({ t: "join", characterId: charId })); return; }
  if (ws && ws.readyState === WebSocket.CONNECTING) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws?token=${session.token}`);
  ws.onopen = () => ws?.send(JSON.stringify({ t: "join", characterId: wsChar }));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "players") useGame.setState({ players: m.players });
    if (m.t === "chat") useGame.setState((s) => ({ chat: [...s.chat, m].slice(-60) }));
  };
  ws.onclose = () => { ws = null; setTimeout(() => { if (useGame.getState().charId && session.token) joinPresence(useGame.getState().charId!); }, 5000); };
}
export function sendChat(text: string, channel: ChatChannel = "zone") {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "chat", text, channel }));
}
