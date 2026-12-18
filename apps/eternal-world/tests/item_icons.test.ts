import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMBAT_SKILLS, ITEMS, LIFE_SKILLS, PETS, arenaTier } from "../shared/data";

// 픽셀 아이콘이 모두 있어야 한다 (없으면 python3 tools/pixelcore/icons.py 에 추가).
describe("pixel icons", () => {
  it("every item · skill · life skill · arena tier · pet · tab has client/public/sprites/<name>.png", () => {
    const names = [
      ...Object.keys(ITEMS).map((id) => `item_${id}`),
      ...COMBAT_SKILLS.map((s) => `skill_${s.id}`),
      ...LIFE_SKILLS.map((s) => `life_${s.id}`),
      ...[0, 1100, 1250, 1400, 1600].map((r) => `tier_${arenaTier(r).id}`),
      ...PETS.map((p) => `peticon_${p.id}`),
      ...["activity", "character", "skill", "bag", "craft", "shop", "dungeon", "arena", "pet", "boss", "guild", "wallet", "sales", "rank"].map((t) => `tab_${t}`),
      "ui_frame",
    ];
    const missing = names.filter((n) => !existsSync(new URL(`../client/public/sprites/${n}.png`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});
