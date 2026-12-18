"""아이템 아이콘 16×16 픽셀 PNG 를 id 마다 그린다 → client/public/sprites/item_<id>.png
도형을 그린 뒤 자동 음영(왼쪽 위 밝게 · 오른쪽 아래 어둡게)과 1px 외곽선을 입힌다.
python3 tools/pixelcore/icons.py [out_dir]   (기본: client/public/sprites)
새 아이템을 shared/data.ts 에 넣으면 여기 MATS 나 장비 표에도 넣는다 (테스트가 빠진 파일을 잡는다)."""
import os
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "../../client/public/sprites")
N = 16
INK = (26, 20, 34, 255)


def hexc(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c[:3]) + (255,)


# ── 도형 (d: ImageDraw, c: 주색) ──
def log(d, c):
    d.rectangle([2, 6, 12, 11], fill=c)
    d.ellipse([10, 5, 14, 12], fill=shade(c, 1.35))
    d.point([(12, 8), (12, 9)], fill=shade(c, 0.8))
    d.line([(4, 8), (8, 8)], fill=shade(c, 0.8))


def ore(d, c):
    d.polygon([(3, 11), (4, 6), (7, 3), (11, 4), (13, 8), (12, 12), (6, 13)], fill=hexc("#7a7480"))
    for p in [(6, 6), (9, 8), (7, 10), (10, 5), (11, 10)]:
        d.rectangle([p[0], p[1], p[0] + 1, p[1]], fill=c)


def gem(d, c):
    d.polygon([(4, 6), (6, 3), (10, 3), (12, 6), (8, 13)], fill=c)
    d.line([(4, 6), (12, 6)], fill=shade(c, 1.4))
    d.line([(8, 6), (8, 12)], fill=shade(c, 0.8))


def fish(d, c):
    d.ellipse([2, 5, 11, 11], fill=c)
    d.polygon([(10, 8), (14, 4), (14, 12)], fill=shade(c, 0.85))
    d.point((4, 7), fill=INK)
    d.line([(3, 9), (9, 9)], fill=shade(c, 1.3))


def herb(d, c):
    d.line([(8, 14), (8, 6)], fill=hexc("#4f7a2c"))
    d.ellipse([3, 4, 8, 8], fill=c)
    d.ellipse([8, 2, 13, 6], fill=c)
    d.ellipse([8, 8, 13, 12], fill=shade(c, 0.9))


def lotus(d, c):
    d.ellipse([2, 9, 14, 13], fill=hexc("#3f7a5a"))
    d.polygon([(8, 2), (10, 8), (6, 8)], fill=c)
    d.polygon([(3, 5), (8, 10), (5, 10)], fill=shade(c, 0.9))
    d.polygon([(13, 5), (11, 10), (8, 10)], fill=shade(c, 0.9))


def bar(d, c):
    d.polygon([(2, 12), (4, 6), (12, 6), (14, 12)], fill=c)
    d.line([(4, 7), (12, 7)], fill=shade(c, 1.35))


def blob(d, c):
    d.ellipse([2, 5, 14, 14], fill=c)
    d.ellipse([5, 7, 7, 9], fill=shade(c, 1.5))


def hide(d, c):
    d.polygon([(3, 4), (6, 3), (10, 4), (13, 3), (13, 8), (12, 13), (8, 12), (4, 13), (3, 8)], fill=c)
    d.line([(6, 7), (10, 9)], fill=shade(c, 0.75))


def earring(d, c):
    d.ellipse([5, 2, 11, 8], outline=hexc("#e0b84a"), width=2)
    d.polygon([(8, 9), (11, 12), (8, 15), (5, 12)], fill=c)


def bark(d, c):
    d.polygon([(4, 2), (12, 3), (11, 14), (5, 13)], fill=c)
    for x in (6, 8, 10):
        d.line([(x, 4), (x - 1, 12)], fill=shade(c, 0.7))


def feather(d, c):
    d.polygon([(12, 2), (14, 5), (6, 12), (4, 10)], fill=c)
    d.line([(3, 14), (13, 3)], fill=shade(c, 1.5))


def wing(d, c):
    d.polygon([(2, 4), (14, 3), (13, 8), (11, 7), (9, 11), (7, 8), (4, 12)], fill=c)


def lamp(d, c):
    d.rectangle([7, 1, 9, 2], fill=hexc("#5a4a3a"))
    d.rectangle([4, 3, 12, 13], fill=hexc("#6a5030"))
    d.rectangle([6, 5, 10, 11], fill=c)


def core(d, c):
    d.polygon([(8, 1), (14, 8), (8, 15), (2, 8)], fill=c)
    d.polygon([(8, 5), (11, 8), (8, 11), (5, 8)], fill=shade(c, 1.4))


def fang(d, c):
    d.polygon([(4, 2), (12, 2), (9, 14), (8, 14)], fill=c)


def scale_(d, c):
    d.polygon([(8, 2), (13, 6), (12, 12), (8, 14), (4, 12), (3, 6)], fill=c)
    d.arc([5, 5, 11, 13], 200, 340, fill=shade(c, 1.4))


def orb(d, c):
    d.ellipse([2, 2, 14, 14], fill=c)
    d.ellipse([5, 4, 8, 7], fill=shade(c, 1.7))


def egg(d, c):
    d.ellipse([3, 1, 13, 15], fill=c)
    for p in [(6, 6), (10, 9), (7, 11)]:
        d.rectangle([p[0], p[1], p[0] + 1, p[1] + 1], fill=hexc("#9a6ad0"))


def potion(big):
    def f(d, c):
        d.rectangle([7, 1, 9, 4], fill=hexc("#b8c4d0"))
        d.rectangle([6, 1, 10, 1], fill=hexc("#8a5a3a"))
        if big:
            d.ellipse([2, 4, 14, 15], fill=c)
        else:
            d.ellipse([4, 6, 12, 14], fill=c)
    return f


# ── 장비 (c: 단계 금속색) ──
def sword(d, c):
    d.line([(4, 12), (13, 3)], fill=c, width=2)
    d.line([(3, 9), (7, 13)], fill=hexc("#8a6a3a"))
    d.line([(2, 14), (4, 12)], fill=hexc("#5a3a22"), width=2)


def staff(d, c):
    d.line([(3, 14), (11, 5)], fill=hexc("#7a5030"), width=2)
    d.ellipse([9, 1, 14, 6], fill=c)


def bow(d, c):
    d.arc([1, 1, 14, 14], 220, 50, fill=c, width=2)
    d.line([(4, 3), (13, 12)], fill=hexc("#e8e0d0"))


def daggers(d, c):
    d.line([(3, 9), (9, 3)], fill=c, width=2)
    d.line([(7, 13), (13, 7)], fill=c, width=2)
    d.point([(2, 10), (6, 14)], fill=hexc("#5a3a22"))


def helmet(d, c):
    d.chord([2, 2, 14, 16], 180, 360, fill=c)
    d.rectangle([2, 9, 14, 11], fill=c)
    d.rectangle([5, 9, 11, 10], fill=INK)


def armor(d, c):
    d.polygon([(2, 3), (6, 2), (10, 2), (14, 3), (13, 7), (12, 14), (4, 14), (3, 7)], fill=c)
    d.line([(8, 4), (8, 13)], fill=shade(c, 0.75))


def gloves(d, c):
    d.rectangle([4, 4, 11, 12], fill=c)
    d.rectangle([11, 6, 13, 9], fill=c)
    d.rectangle([4, 12, 11, 14], fill=shade(c, 0.7))


def boots(d, c):
    d.polygon([(4, 2), (9, 2), (9, 10), (14, 11), (14, 14), (4, 14)], fill=c)
    d.line([(4, 12), (14, 12)], fill=shade(c, 0.7))


def ring(d, c):
    d.ellipse([3, 5, 13, 15], outline=c, width=2)
    d.polygon([(8, 1), (11, 4), (8, 7), (5, 4)], fill=hexc("#5ad0e8"))


MATS = {
    "oak_log": (log, "#9a6a3a"), "elder_log": (log, "#6a4a2a"), "frost_log": (log, "#8ab0c0"),
    "copper_ore": (ore, "#d07a3a"), "iron_ore": (ore, "#c8c8d0"), "silver_ore": (ore, "#e8f0ff"), "mithril_ore": (gem, "#5ae0e0"),
    "minnow": (fish, "#a8b8c8"), "trout": (fish, "#c0905a"), "ice_salmon": (fish, "#e88a6a"),
    "meadow_herb": (herb, "#6ac04a"), "moonleaf": (herb, "#8ab0e8"), "frost_lotus": (lotus, "#d8e8ff"),
    "copper_bar": (bar, "#d07a3a"), "iron_bar": (bar, "#a8a8b8"), "silver_bar": (bar, "#e0e8f0"), "mithril_bar": (bar, "#5ad8d8"),
    "slime_jelly": (blob, "#5ad05a"), "boar_hide": (hide, "#8a5a3a"), "goblin_ear": (earring, "#d04a4a"),
    "wolf_pelt": (hide, "#8a8a98"), "treant_bark": (bark, "#6a5030"), "elf_feather": (feather, "#6a4a9a"),
    "bat_wing": (wing, "#5a3a6a"), "kobold_lamp": (lamp, "#ffc04a"), "golem_core": (core, "#ff9a3a"),
    "frost_fang": (fang, "#e0f0ff"), "troll_hide": (hide, "#8ac8e0"), "wyrm_scale": (scale_, "#5a9ad0"),
    "boss_core": (orb, "#a05ae0"), "pet_egg": (egg, "#f0e8d8"),
    "potion_small": (potion(False), "#e04a5a"), "potion_large": (potion(True), "#e04a8a"),
}
TIER = ["#b07a4a", "#a8b0c0", "#7ab8f0", "#f0c84a"]   # 1 청동 · 2 강철 · 3 푸른 은 · 4 금
GEAR = {"warrior_weapon": sword, "mage_weapon": staff, "ranger_weapon": bow, "assassin_weapon": daggers,
        "helmet": helmet, "armor": armor, "gloves": gloves, "boots": boots, "ring": ring}


def finish(img):
    """자동 음영 + 외곽선. 투명 이웃 쪽 가장자리로 빛 방향을 정한다."""
    px, out = img.load(), img.copy()
    o = out.load()
    on = lambda x, y: 0 <= x < N and 0 <= y < N and px[x, y][3] > 0
    for y in range(N):
        for x in range(N):
            if on(x, y):
                if not on(x - 1, y) or not on(x, y - 1):
                    o[x, y] = shade(px[x, y], 1.25)
                elif not on(x + 1, y) or not on(x, y + 1):
                    o[x, y] = shade(px[x, y], 0.72)
            elif any(on(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                o[x, y] = INK
    return out


def draw(fn, color):
    img = Image.new("RGBA", (N, N))
    fn(ImageDraw.Draw(img), hexc(color))
    return finish(img)


items = {k: (f, c) for k, (f, c) in MATS.items()}
for t, col in enumerate(TIER):
    for key, f in GEAR.items():
        items[f"t{t + 1}_{key}"] = (f, col)
os.makedirs(OUT, exist_ok=True)
for iid, (f, c) in items.items():
    draw(f, c).save(os.path.join(OUT, f"item_{iid}.png"))
print(len(items), "icons →", os.path.abspath(OUT))
