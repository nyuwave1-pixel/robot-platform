"""pixelcore 1× 촬영(?f=0..3 의 final + depth)을 id 마다 4칸 가로 시트 PNG 로 자른다.
depth 가 배경(0,0) 과 같은 px 는 투명, 2배 확대. 칸 순서: 0 쉼 · 1 들숨 · 2 공격 준비 · 3 공격.
python3 cutout.py <shots/이름> <out_dir> <prefix> <칸너비> <칸높이> flip|keep|trim id1 id2 ...
  (<shots/이름>_f0.png, <shots/이름>_f0_depth.png … _f3 을 읽는다. _f0 이 없으면 <shots/이름>.png 한 장 → 1칸)
  직업: hero 25 33 flip warrior mage ranger assassin   (heroes.js)
  몬스터 · 보스 · 펫: mon 30 28 keep … / boss 80 80 keep … / pet 20 20 flip …   (creatures.js ?set=)
  장식 · 바닥: prop 46 56 trim tree … / tile 36 18 keep aether_plains_0 …   (scenery.js ?set=props|tiles)"""
import os
import sys
from PIL import Image

shots, out, prefix, cw, ch, mode, *ids = sys.argv[1:]
cw, ch = int(cw), int(ch)
FRAMES = 4 if os.path.exists(f"{shots}_f0.png") else 1   # 프레임 없는 촬영 (scenery.js) 은 <shots/이름>.png 한 장
path = lambda f, kind="": f"{shots}_f{f}{kind}.png" if FRAMES > 1 else f"{shots}{kind}.png"
sheets = [Image.new("RGBA", (cw * FRAMES, ch)) for _ in ids]
for f in range(FRAMES):
    img, dep = Image.open(path(f)).convert("RGBA"), Image.open(path(f, "_depth")).convert("RGB")
    assert img.size == (cw * len(ids), ch), (img.size, cw * len(ids), ch)
    bg = dep.getpixel((0, 0))
    for x in range(img.width):
        for y in range(img.height):
            if dep.getpixel((x, y)) == bg:
                img.putpixel((x, y), (0, 0, 0, 0))
    for i, cid in enumerate(ids):
        cell = img.crop((i * cw, 0, i * cw + cw, ch))
        px, seen = cell.load(), set()  # 옆 칸에서 넘어온 조각: 칸 가장자리에 닿고 12 px 미만이면 지운다
        for x0 in range(cw):
            for y0 in range(ch):
                if (x0, y0) in seen or not px[x0, y0][3]:
                    continue
                part, todo = [], [(x0, y0)]
                seen.add((x0, y0))
                while todo:
                    x, y = todo.pop(); part.append((x, y))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            q = (x + dx, y + dy)
                            if 0 <= q[0] < cw and 0 <= q[1] < ch and q not in seen and px[q][3]:
                                seen.add(q); todo.append(q)
                if len(part) < 12 and any(x in (0, cw - 1) for x, _ in part):
                    for q in part:
                        px[q] = (0, 0, 0, 0)
        if mode == "flip":
            cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
        assert cell.getbbox(), f"{cid} f{f}: 빈 칸"
        sheets[i].paste(cell, (f * cw, 0))
for cid, sheet in zip(ids, sheets):
    w, h = cw * FRAMES, ch
    if mode == "trim":  # 장식: 그림만 남기되 발끝 행(칸 높이의 0.92)이 그대로 0.92 에 오게 — 게임의 origin 과 이름표 높이가 맞는다
        x0, y0, x1, _ = sheet.getbbox()
        foot = round(ch * 0.92)
        h = max(foot - y0 + 1, round((foot - y0) / 0.92))
        sheet, w = sheet.crop((x0, y0, x1, y0 + h)), x1 - x0
    sheet.resize((w * 2, h * 2), Image.NEAREST).save(f"{out}/{prefix}_{cid}.png", optimize=True)
    print(prefix, cid, "ok")
