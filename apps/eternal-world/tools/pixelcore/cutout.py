"""pixelcore 1× 촬영(final + depth)을 칸별 투명 PNG 로 자른다: depth 가 배경(0,0) 과 같은 px 는 투명.
python3 cutout.py <h1.png> <h1_depth.png> <out_dir> warrior mage ranger assassin   (칸 25×33 → 좌우 반전 · 2배 = 50×66)"""
import sys
from PIL import Image

final, depth, out, *ids = sys.argv[1:]
img, dep = Image.open(final).convert("RGBA"), Image.open(depth).convert("RGB")
bg = dep.getpixel((0, 0))
assert img.width == 25 * len(ids) and img.height == 33, (img.size, len(ids))
for x in range(img.width):
    for y in range(img.height):
        if dep.getpixel((x, y)) == bg:
            img.putpixel((x, y), (0, 0, 0, 0))
for i, cid in enumerate(ids):
    cell = img.crop((i * 25, 0, i * 25 + 25, 33)).transpose(Image.FLIP_LEFT_RIGHT)
    assert cell.getbbox(), f"{cid}: 빈 칸"
    cell.resize((50, 66), Image.NEAREST).save(f"{out}/hero_{cid}.png", optimize=True)
    print(cid, "ok")
