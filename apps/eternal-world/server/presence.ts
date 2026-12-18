/**
 * 실시간 접속 (WebSocket /ws): 같은 지역에 있는 다른 플레이어를 보여 주고 지역 채팅을 전달한다.
 * 보상 · 전투 결과는 여기서 다루지 않는다 (HTTP API 의 서버 정산만 인정).
 * 단일 서버 메모리 기준 — 서버를 여러 대로 늘리면 Redis pub/sub 으로 옮긴다 (docs/ETERNAL_WORLD_ARCHITECTURE.md).
 */
import type { FastifyInstance } from "fastify";
import { WebSocketServer, WebSocket } from "ws";
import type { Db } from "./db";
import { accountFromToken } from "./auth";
import { BOSS_ARENA, ZONE_MAP, NODES, ZONES } from "../shared/data";

interface Peer { ws: WebSocket; accountId: string; charId: string | null; name: string; classId: string; level: number; zone: string; doing: string; lastChat: number; guildId: string | null }

export function zoneOfActivity(a: { type: string; zoneId?: string; nodeId?: string } | null): string {
  if (!a) return ZONES[0].id;
  if (a.type === "hunt" && a.zoneId && ZONE_MAP[a.zoneId]) return a.zoneId;
  if (a.type === "gather" && a.nodeId) return ZONES.find((z) => z.nodes.includes(a.nodeId!))?.id ?? ZONES[0].id;
  if (a.type === "boss") return BOSS_ARENA.id;
  return ZONES[0].id;
}

export function cleanChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
  return s || null;
}

export function attachPresence(app: FastifyInstance, db: Db) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const peers = new Set<Peer>();

  app.server.on("upgrade", async (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/ws") return socket.destroy();
    const acc = await accountFromToken(db, url.searchParams.get("token") ?? undefined).catch(() => null);
    if (!acc || acc.status !== "active") { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const peer: Peer = { ws, accountId: acc.id, charId: null, name: "", classId: "", level: 1, zone: ZONES[0].id, doing: "", lastChat: 0, guildId: null };
      peers.add(peer);
      ws.on("message", async (raw) => {
        let m: Record<string, unknown>;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (m.t === "join" && typeof m.characterId === "string" && /^[0-9a-f-]{36}$/.test(m.characterId)) {
          const r = await db.query(
            "select c.id, c.name, c.class_id, c.level, c.activity, m.guild_id from characters c left join guild_members m on m.character_id = c.id where c.id = $1 and c.account_id = $2",
            [m.characterId, acc.id],
          );
          if (!r.rowCount) return;
          const c = r.rows[0];
          const oldZone = peer.zone;
          Object.assign(peer, { charId: c.id, name: c.name, classId: c.class_id, level: c.level, zone: zoneOfActivity(c.activity), guildId: c.guild_id ?? null });
          peer.doing = c.activity?.type === "hunt" ? `사냥` : c.activity?.type === "gather" ? `${NODES[c.activity.nodeId]?.name ?? ""} 채집` : c.activity?.type === "boss" ? "보스 공격" : "휴식";
          if (oldZone !== peer.zone) broadcastZone(oldZone);
          broadcastZone(peer.zone);
        } else if (m.t === "chat" && peer.charId) {
          const text = cleanChat(m.text);
          const now = Date.now();
          if (!text || now - peer.lastChat < 1500) return;
          peer.lastChat = now;
          // 길드 채팅: 같은 길드원 전체 · 지역 채팅: 같은 지역
          // 길드 소속은 접속 뒤에도 바뀌므로(창설 · 가입 · 탈퇴 · 추방) 보낼 때마다 DB 에서 다시 확인한다.
          const guild = m.channel === "guild";
          let members: Set<string> | null = null;
          if (guild) {
            const r = await db.query<{ guild_id: string; character_id: string }>(
              "select guild_id, character_id from guild_members where guild_id = (select guild_id from guild_members where character_id = $1)",
              [peer.charId],
            ).catch(() => null);
            if (!r) return;
            peer.guildId = r.rows[0]?.guild_id ?? null;
            if (!peer.guildId) return;
            members = new Set(r.rows.map((x) => x.character_id));
          }
          const msg = JSON.stringify({ t: "chat", channel: guild ? "guild" : "zone", from: peer.name, classId: peer.classId, text, at: now });
          for (const p of peers) {
            if (!p.charId || p.ws.readyState !== WebSocket.OPEN) continue;
            if (members ? members.has(p.charId) : p.zone === peer.zone) p.ws.send(msg);
          }
        }
      });
      ws.on("close", () => { peers.delete(peer); broadcastZone(peer.zone); });
    });
  });

  function broadcastZone(zone: string) {
    const list = [...peers].filter((p) => p.zone === zone && p.charId);
    const seen = new Set<string>();
    const players = list.filter((p) => (seen.has(p.charId!) ? false : (seen.add(p.charId!), true))).slice(0, 50)
      .map((p) => ({ id: p.charId, name: p.name, classId: p.classId, level: p.level, doing: p.doing }));
    const msg = JSON.stringify({ t: "players", zone, players });
    for (const p of list) if (p.ws.readyState === WebSocket.OPEN) p.ws.send(msg);
  }

  app.addHook("onClose", async () => { for (const p of peers) p.ws.terminate(); wss.close(); });
}
