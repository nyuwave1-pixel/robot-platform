/**
 * 실시간 접속 (WebSocket /ws): 같은 지역에 있는 다른 플레이어를 보여 주고 지역 채팅을 전달한다.
 * 보상 · 전투 결과는 여기서 다루지 않는다 (HTTP API 의 서버 정산만 인정).
 * 단일 서버 메모리 기준 — 서버를 여러 대로 늘리면 Redis pub/sub 으로 옮긴다 (docs/ETERNAL_WORLD_ARCHITECTURE.md).
 */
import type { FastifyInstance } from "fastify";
import { WebSocketServer, WebSocket } from "ws";
import type { Db } from "./db";
import { accountFromToken } from "./auth";
import { ZONE_MAP, NODES, ZONES } from "../shared/data";

interface Peer { ws: WebSocket; accountId: string; charId: string | null; name: string; classId: string; level: number; zone: string; doing: string; lastChat: number }

export function zoneOfActivity(a: { type: string; zoneId?: string; nodeId?: string } | null): string {
  if (!a) return ZONES[0].id;
  if (a.type === "hunt" && a.zoneId && ZONE_MAP[a.zoneId]) return a.zoneId;
  if (a.type === "gather" && a.nodeId) return ZONES.find((z) => z.nodes.includes(a.nodeId!))?.id ?? ZONES[0].id;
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
      const peer: Peer = { ws, accountId: acc.id, charId: null, name: "", classId: "", level: 1, zone: ZONES[0].id, doing: "", lastChat: 0 };
      peers.add(peer);
      ws.on("message", async (raw) => {
        let m: Record<string, unknown>;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (m.t === "join" && typeof m.characterId === "string" && /^[0-9a-f-]{36}$/.test(m.characterId)) {
          const r = await db.query("select id, name, class_id, level, activity from characters where id = $1 and account_id = $2", [m.characterId, acc.id]);
          if (!r.rowCount) return;
          const c = r.rows[0];
          Object.assign(peer, { charId: c.id, name: c.name, classId: c.class_id, level: c.level, zone: zoneOfActivity(c.activity) });
          peer.doing = c.activity?.type === "hunt" ? `사냥` : c.activity?.type === "gather" ? `${NODES[c.activity.nodeId]?.name ?? ""} 채집` : "휴식";
          broadcastZone(peer.zone);
        } else if (m.t === "chat" && peer.charId) {
          const text = cleanChat(m.text);
          const now = Date.now();
          if (!text || now - peer.lastChat < 1500) return;
          peer.lastChat = now;
          const msg = JSON.stringify({ t: "chat", from: peer.name, classId: peer.classId, text, at: now });
          for (const p of peers) if (p.zone === peer.zone && p.charId && p.ws.readyState === WebSocket.OPEN) p.ws.send(msg);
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
