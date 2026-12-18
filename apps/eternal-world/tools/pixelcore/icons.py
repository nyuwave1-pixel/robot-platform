"""아이콘 16×16 픽셀 PNG → client/public/sprites/: item_<id> (아이템) · skill_<id> (전투 스킬) · life_<id> (생활 기술)
· tier_<id> (아레나 등급) · tab_<id> (하단 탭) · peticon_<id> (펫 시트 pet_<id>.png 의 첫 칸을 잘라 씀) · ui_frame (패널 틀)
도형을 그린 뒤 자동 음영(왼쪽 위 밝게 · 오른쪽 아래 어둡게)과 1px 외곽선을 입힌다.
python3 tools/pixelcore/icons.py [out_dir]   (기본: client/public/sprites)
새 아이템 · 스킬을 shared/data.ts 에 넣으면 여기 표에도 넣는다 (테스트가 빠진 파일을 잡는다)."""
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


# ── 스킬 · 생활 · 등급 ──
def hammer(d, c):
    d.line([(4, 13), (9, 6)], fill=hexc("#7a5030"), width=2)
    d.polygon([(6, 3), (10, 1), (14, 6), (10, 8)], fill=c)


def shield(d, c):
    d.polygon([(3, 2), (13, 2), (13, 8), (8, 14), (3, 8)], fill=c)
    d.line([(8, 3), (8, 12)], fill=shade(c, 1.4))


def heart(d, c):
    d.ellipse([2, 3, 8, 9], fill=c)
    d.ellipse([8, 3, 14, 9], fill=c)
    d.polygon([(2, 7), (14, 7), (8, 14)], fill=c)
    d.rectangle([7, 5, 9, 9], fill=hexc("#ffffff"))
    d.rectangle([6, 6, 10, 8], fill=hexc("#ffffff"))


def flame(d, c):
    d.polygon([(8, 1), (13, 8), (12, 13), (8, 15), (4, 13), (3, 8), (6, 5)], fill=c)
    d.polygon([(8, 7), (10, 11), (8, 14), (6, 11)], fill=hexc("#ffe07a"))


def meteor(d, c):
    d.line([(2, 2), (9, 9)], fill=shade(c, 0.8), width=3)
    d.ellipse([7, 7, 14, 14], fill=c)
    d.ellipse([9, 9, 11, 11], fill=hexc("#ffe07a"))


def lotus_aura(d, c):
    d.ellipse([1, 1, 15, 15], outline=c, width=1)
    lotus(d, c)


def sparkle(d, c):
    d.polygon([(8, 1), (10, 6), (15, 8), (10, 10), (8, 15), (6, 10), (1, 8), (6, 6)], fill=c)
    d.rectangle([2, 2, 3, 3], fill=c)
    d.rectangle([12, 12, 13, 13], fill=c)


def arrow(d, c):
    d.line([(2, 14), (12, 4)], fill=hexc("#8a6a3a"), width=1)
    d.polygon([(14, 2), (13, 7), (9, 3)], fill=c)
    d.line([(2, 11), (5, 14)], fill=hexc("#e8e0d0"))


def wind(d, c):
    d.arc([2, 2, 12, 8], 180, 360, fill=c, width=2)
    d.line([(2, 8), (12, 8)], fill=c, width=2)
    d.line([(4, 12), (14, 12)], fill=c, width=2)
    d.arc([10, 9, 15, 15], 270, 90, fill=c, width=2)


def bandage(d, c):
    d.polygon([(2, 10), (10, 2), (14, 6), (6, 14)], fill=c)
    d.rectangle([7, 7, 9, 9], fill=hexc("#e04a5a"))


def eye(d, c):
    d.ellipse([1, 4, 15, 12], fill=hexc("#f0ece0"))
    d.ellipse([5, 4, 11, 12], fill=c)
    d.ellipse([7, 6, 9, 9], fill=INK)


def crescent(d, c):
    d.ellipse([2, 2, 14, 14], fill=c)
    d.ellipse([6, 0, 16, 11], fill=(0, 0, 0, 0))


def drop(d, c):
    d.polygon([(8, 1), (12, 8), (4, 8)], fill=c)
    d.ellipse([4, 5, 12, 14], fill=c)


def axe(d, c):
    d.line([(4, 14), (11, 3)], fill=hexc("#7a5030"), width=2)
    d.chord([7, 1, 15, 9], 270, 90, fill=c)


def pickaxe(d, c):
    d.line([(4, 14), (10, 5)], fill=hexc("#7a5030"), width=2)
    d.arc([2, 1, 15, 11], 200, 340, fill=c, width=2)


def rod(d, c):
    d.line([(2, 14), (13, 2)], fill=hexc("#8a6a3a"), width=1)
    d.line([(13, 2), (13, 11)], fill=hexc("#e8e0d0"))
    d.ellipse([11, 10, 15, 14], fill=c)


def crown(d, c):
    d.polygon([(2, 12), (2, 4), (5, 8), (8, 2), (11, 8), (14, 4), (14, 12)], fill=c)
    d.point([(5, 10), (8, 10), (11, 10)], fill=hexc("#e04a5a"))


def medal(d, c):
    d.polygon([(4, 1), (7, 1), (9, 6), (7, 7)], fill=hexc("#4a7ad0"))
    d.polygon([(12, 1), (9, 1), (7, 6), (9, 7)], fill=hexc("#d04a4a"))
    d.ellipse([3, 5, 13, 15], fill=c)
    d.ellipse([6, 8, 10, 12], fill=shade(c, 0.8))


SKILLS = {
    "w_smash": (hammer, "#a8b0c0"), "w_wall": (shield, "#4a7ad0"), "w_endure": (heart, "#e04a5a"), "w_rage": (flame, "#ff6a2a"),
    "m_fireball": (meteor, "#ff7a3a"), "m_shield": (orb, "#5a9aff"), "m_meditate": (lotus_aura, "#c8a0ff"), "m_focus": (sparkle, "#ffe07a"),
    "r_pierce": (arrow, "#c8d0e0"), "r_rapid": (wind, "#9ae0d0"), "r_firstaid": (bandage, "#f0e0c8"), "r_hawkeye": (eye, "#c08a3a"),
    "a_assassinate": (sword, "#8a8aa8"), "a_shadow": (crescent, "#7a6ad0"), "a_leech": (drop, "#c02a3a"), "a_venom": (potion(False), "#6ad04a"),
}
LIFE = {"woodcutting": (axe, "#a8b0c0"), "mining": (pickaxe, "#a8b0c0"), "fishing": (rod, "#e04a5a"),
        "herbalism": (herb, "#6ac04a"), "smithing": (hammer, "#a8b0c0"), "alchemy": (potion(True), "#8a5ae0")}
TIERS = {"grandmaster": (crown, "#f0c84a"), "diamond": (gem, "#7ae0f0"), "gold": (medal, "#f0c84a"),
         "silver": (medal, "#d0d8e0"), "bronze": (medal, "#c0804a")}



# ── 하단 탭 · UI 틀 ──
def book(d, c):
    d.rectangle([3, 2, 13, 14], fill=c)
    d.rectangle([3, 2, 4, 14], fill=shade(c, 0.6))
    d.rectangle([6, 5, 11, 6], fill=hexc("#f0e8d0"))


def bag(d, c):
    d.arc([5, 1, 11, 8], 180, 360, fill=hexc("#5a3a22"), width=2)
    d.ellipse([2, 4, 14, 15], fill=c)
    d.rectangle([6, 8, 10, 10], fill=hexc("#f0c84a"))


def coin(d, c):
    d.ellipse([2, 2, 14, 14], fill=c)
    d.rectangle([7, 5, 9, 11], fill=shade(c, 0.7))


def coins(d, c):
    for y in (11, 8, 5):
        d.ellipse([3, y, 13, y + 4], fill=c)
        d.line([(4, y + 2), (12, y + 2)], fill=shade(c, 0.75))


def gate(d, c):
    d.rectangle([2, 3, 14, 14], fill=c)
    for x in (2, 6, 10):
        d.rectangle([x, 1, x + 2, 3], fill=c)
    d.chord([5, 7, 11, 17], 180, 360, fill=INK)


def swords(d, c):
    d.line([(3, 13), (13, 3)], fill=c, width=2)
    d.line([(3, 3), (13, 13)], fill=c, width=2)
    d.line([(2, 10), (6, 14)], fill=hexc("#8a6a3a"))
    d.line([(10, 14), (14, 10)], fill=hexc("#8a6a3a"))


def skull(d, c):
    d.ellipse([2, 1, 14, 12], fill=c)
    d.rectangle([5, 10, 11, 14], fill=c)
    d.rectangle([4, 5, 6, 7], fill=INK)
    d.rectangle([10, 5, 12, 7], fill=INK)


def trophy(d, c):
    d.chord([3, -2, 13, 10], 0, 180, fill=c)
    d.rectangle([7, 9, 9, 11], fill=c)
    d.rectangle([4, 12, 12, 14], fill=shade(c, 0.75))
    d.arc([0, 1, 5, 7], 90, 270, fill=c)
    d.arc([11, 1, 16, 7], 270, 90, fill=c)


def scroll(d, c):
    d.rectangle([3, 3, 13, 13], fill=c)
    d.rectangle([2, 2, 14, 3], fill=shade(c, 0.7))
    d.rectangle([2, 13, 14, 14], fill=shade(c, 0.7))
    d.line([(5, 6), (11, 6)], fill=shade(c, 0.6))
    d.line([(5, 9), (10, 9)], fill=shade(c, 0.6))


TABS = {"activity": (scroll, "#e8d8a8"), "skill": (book, "#4a7ad0"), "bag": (bag, "#a8703a"), "craft": (hammer, "#a8b0c0"),
        "shop": (coin, "#f0c84a"), "dungeon": (gate, "#8a8a98"), "arena": (swords, "#c8d0e0"), "boss": (skull, "#e8e0d0"),
        "guild": (shield, "#4a7ad0"), "wallet": (gem, "#5ae0e0"), "sales": (coins, "#f0c84a"), "rank": (trophy, "#f0c84a")}


def frame():
    """패널 틀 12×12 (border-image slice 4): 둥근 모서리 1px · 금테 · 짙은 안쪽선 · 가운데 투명."""
    img = Image.new("RGBA", (12, 12))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 11, 11], outline=INK)
    d.rectangle([1, 1, 10, 10], outline=hexc("#f7c75b"))
    d.rectangle([2, 2, 9, 9], outline=hexc("#8a5d08"))
    d.rectangle([3, 3, 8, 8], outline=(0, 0, 0, 140))
    for x, y in ((0, 0), (11, 0), (0, 11), (11, 11)):
        img.putpixel((x, y), (0, 0, 0, 0))
    for x, y in ((1, 1), (10, 1), (1, 10), (10, 10)):
        img.putpixel((x, y), INK)
    return img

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


icons = {f"item_{k}": v for k, v in MATS.items()}
for t, col in enumerate(TIER):
    for key, f in GEAR.items():
        icons[f"item_t{t + 1}_{key}"] = (f, col)
icons |= {f"tab_{k}": v for k, v in TABS.items()}
icons |= {f"skill_{k}": v for k, v in SKILLS.items()} | {f"life_{k}": v for k, v in LIFE.items()} | {f"tier_{k}": v for k, v in TIERS.items()}
os.makedirs(OUT, exist_ok=True)
for name, (f, c) in icons.items():
    draw(f, c).save(os.path.join(OUT, f"{name}.png"))
frame().save(os.path.join(OUT, "ui_frame.png"))
crops = {"peticon_" + p[4:]: p for p in os.listdir(OUT) if p.startswith("pet_")} | {"tab_character.png": "hero_warrior.png", "tab_pet.png": "pet_ember_fox.png"}
for out_name, p in crops.items():   # 시트 첫 칸, 투명 여백을 잘라 정사각형으로 (펫 아이콘 · 캐릭터 탭)
    sheet = Image.open(os.path.join(OUT, p))
    cw = sheet.width // 4
    cell = sheet.crop((0, 0, cw, sheet.height))
    box = cell.getbbox()
    side = max(box[2] - box[0], box[3] - box[1])
    sq = Image.new("RGBA", (side, side))
    sq.paste(cell.crop(box), ((side - box[2] + box[0]) // 2, side - box[3] + box[1]))
    sq.save(os.path.join(OUT, out_name))
print(len(icons) + len(crops), "icons + ui_frame →", os.path.abspath(OUT))
