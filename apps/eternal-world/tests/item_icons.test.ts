import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ITEMS } from "../shared/data";

// 아이템마다 픽셀 아이콘이 있어야 한다 (없으면 python3 tools/pixelcore/icons.py 에 추가).
describe("item icons", () => {
  it("every item has client/public/sprites/item_<id>.png", () => {
    const missing = Object.keys(ITEMS).filter((id) => !existsSync(new URL(`../client/public/sprites/item_${id}.png`, import.meta.url)));
    expect(missing).toEqual([]);
  });
});
