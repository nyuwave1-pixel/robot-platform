/**
 * shared/data.ts 의 게임 데이터를 Unity 클라이언트용 JSON 으로 내보낸다 (같은 원본을 공유해 값이 어긋나지 않게).
 * Unity 의 JsonUtility 는 사전(dictionary)을 못 읽으므로 모두 배열로 바꾼다.
 * 실행: npm run export:unity
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CLASSES, COMBAT_SKILLS, MONSTERS, NODES, ZONES } from "../shared/data";

const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
const data = {
  version: 1,
  classes: Object.values(CLASSES).map((c) => ({ id: c.id, name: c.name, desc: c.desc, color: hex(c.color), interval: c.base.interval })),
  zones: ZONES.map((z) => ({ id: z.id, name: z.name, desc: z.desc, minLevel: z.levels[0], maxLevel: z.levels[1], monsters: z.monsters, nodes: z.nodes, ground: hex(z.ground), accent: hex(z.accent) })),
  monsters: Object.values(MONSTERS).map((m) => ({ id: m.id, name: m.name, level: m.level, hp: m.hp, atk: m.atk, def: m.def, exp: m.exp, color: hex(m.color), boss: !!m.boss })),
  nodes: Object.values(NODES).map((n) => ({ id: n.id, name: n.name, skill: n.skill, reqLevel: n.reqLevel, actionSec: n.actionSec })),
  strikes: COMBAT_SKILLS.filter((s) => s.kind === "strike").map((s) => ({ id: s.id, classId: s.classId, name: s.name, icon: s.icon, cooldown: s.cooldown ?? 0 })),
};
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "unity", "EternalWorld", "Assets", "Resources", "ew_data.json");
writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
console.log(`wrote ${out}: ${data.classes.length} classes, ${data.zones.length} zones, ${data.monsters.length} monsters, ${data.nodes.length} nodes`);
