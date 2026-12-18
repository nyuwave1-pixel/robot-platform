"""pixelcore 1× 촬영(final + depth)을 칸별 투명 PNG 로 자른다: depth 가 배경(0,0) 과 같은 px 는 투명, 2배 확대.
python3 cutout.py <final.png> <depth.png> <out_dir> <prefix> <칸너비> <칸높이> flip|keep id1 id2 ...
  직업: hero 25 33 flip warrior mage ranger assassin   (heroes.js)
  몬스터 · 보스 · 펫: mon 30 28 keep … / boss 80 80 keep … / pet 20 20 flip …   (creatures.js ?set=)"""
import sys
from PIL import Image

final, depth, out, prefix, cw, ch, mode, *ids = sys.argv[1:]
cw, ch = int(cw), int(ch)
img, dep = Image.open(final).convert("RGBA"), Image.open(depth).convert("RGB")
bg = dep.getpixel((0, 0))
assert img.size == (cw * len(ids), ch), (img.size, cw * len(ids), ch)
for x in range(img.width):
    for y in range(img.height):
        if dep.getpixel((x, y)) == bg:
            img.putpixel((x, y), (0, 0, 0, 0))
for i, cid in enumerate(ids):
    cell = img.crop((i * cw, 0, i * cw + cw, ch))
    if mode == "flip":
        cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
    assert cell.getbbox(), f"{cid}: 빈 칸"
    cell.resize((cw * 2, ch * 2), Image.NEAREST).save(f"{out}/{prefix}_{cid}.png", optimize=True)
    print(prefix, cid, "ok")
