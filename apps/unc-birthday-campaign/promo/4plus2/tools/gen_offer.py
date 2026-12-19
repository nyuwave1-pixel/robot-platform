"""Generates the per-offer Christmas ampoule-gift popup (560x620) and thumbnail (1000x1000) sources."""
import os
def jars(n,w,ov): return ''.join(f'<img src="../assets/jar.webp" alt="" style="width:{w}px{";margin-left:%dpx"%(-ov) if i else ""}">' for i in range(n))
def amps(n,h,ov): return ''.join(f'<img src="../assets/ampoule_bottle.png" alt="" style="height:{h}px{";margin-left:%dpx"%(-ov) if i else ""}">' for i in range(n))
def grp(inner,cls='',lb=''): return f'<div class="grp {cls}"><div class="imgs">{inner}</div>' + (f'<span class="lb">{lb}</span>' if lb else '') + '</div>'
def op(s,size,mx,pb): return f'<span class="op" style="font-size:{size}px;margin:0 {mx}px {pb}px">{s}</span>'

def ghost(size,mx): return f'<span class="op" style="font-size:{size}px;margin:0 {mx}px;visibility:hidden">+</span>'
OFFERS = {
 'o1': dict(k='벌스데이 크림 <b>1개</b> 구매 시', n='1', tag='OFFER 01 · 단품',
            price='단품<b>249,000</b>원<span class="dot">·</span>226PV · 158CV', chip=''),
 'o2': dict(k='벌스데이 크림 <b>4+2</b> 구매 시', n='4', tag='OFFER 02 · 4+2 패키지',
            price='총 6개<b>1,100,000</b>원<s>1,494,000</s>', chip='<span class="chip">26% OFF</span>'),
}
LINEUP = {
 ('popup','o1'): grp(jars(1,200,0),'','벌스데이 크림 <b>1</b>') + op('+',40,16,60) + grp(amps(1,210,0),'g-amp','앰플 증정 <b>1</b>'),
 ('popup','o2'): [('top:212px;height:104px', grp(jars(4,76,6),'','구매 <b>4</b>') + op('+',26,8,34) + grp(jars(2,76,6),'g-gift','증정 <b>2</b>')),
                 ('top:322px;height:126px', op('+',34,12,44) + grp(amps(4,96,-6),'g-amp','앰플 증정 <b>4</b>') + ghost(34,12))],
 ('thumb','o1'): grp(jars(1,360,0),'','벌스데이 크림 <b>1</b>') + op('+',64,26,130) + grp(amps(1,390,0),'g-amp','앰플 증정 <b>1</b>'),
 ('thumb','o2'): [('top:360px;height:180px', grp(jars(4,134,10),'','구매 <b>4</b>') + op('+',44,12,64) + grp(jars(2,134,10),'g-gift','증정 <b>2</b>')),
                 ('top:556px;height:262px', op('+',60,20,100) + grp(amps(4,206,-12),'g-amp','앰플 증정 <b>4</b>') + ghost(60,20))],
}
# geometry per format
G = {
 'popup': dict(W=560, H=620, sq='c01_square.jpg', bg='left:-120px;top:-40px;width:800px;height:800px', frame=12, fc=14,
   logo='top:30px;width:108px;margin-left:-54px', script='top:50px;font-size:22px', label='top:88px;font-size:12.5px;gap:12px', labelw=40,
   k='top:110px;font-size:21px', v='top:132px;font-size:32px', vn=78, vns=28,
   glow='top:330px;width:460px;height:260px', floor='top:430px;left:40px;right:40px', lineup='top:200px;height:250px;--lbsize:12px;--lbgap:9px',
   price='top:466px;font-size:14px', priceb=24, gift='top:498px;font-size:12.5px', dl='top:526px;left:40px;right:40px;height:46px', dlf=17, eyebrow='top:588px;font-size:9px',
   orns=[[52,0,58,34,"gold"],[92,0,26,20,"red"],[510,0,70,38,"red"],[470,0,34,22,"gold"],[26,0,110,18,"green"]], snow=70,
   glints=[[150,66,26,0.1],[412,60,22,0.45],[40,330,20,0.85]]),
 'thumb': dict(W=1000, H=1000, sq='c01_square.jpg', bg='left:-100px;top:0;width:1200px;height:1200px', frame=20, fc=20,
   logo='top:58px;width:160px;margin-left:-80px', script='top:96px;font-size:34px', label='top:154px;font-size:19px;gap:18px', labelw=70,
   k='top:190px;font-size:40px', v='top:232px;font-size:56px', vn=130, vns=46,
   glow='top:600px;width:820px;height:460px', floor='top:780px;left:70px;right:70px', lineup='top:350px;height:466px;--lbsize:18px;--lbgap:14px',
   price='top:826px;font-size:22px', priceb=38, gift='top:868px;font-size:19px', dl='top:906px;left:150px;right:150px;height:58px', dlf=24, eyebrow=None,
   orns=[[86,0,120,60,"gold"],[160,0,60,34,"red"],[44,0,200,26,"green"],[914,0,140,56,"red"],[846,0,66,34,"gold"]], snow=120,
   glints=[[250,330,40,0.1],[800,320,34,0.4],[150,620,26,0.95]]),
}

def lineups(fmt, oid, g):
    L = LINEUP[(fmt, oid)]
    lb = g["lineup"].split(";", 2)[2]  # keep the --lb* vars
    if isinstance(L, str): return f'<div class="abs lineup" style="{g["lineup"]}">{L}</div>'
    return "".join(f'<div class="abs lineup" style="{st};{lb}">{h}</div>' for st, h in L)

def page(fmt, oid):
    g, o = G[fmt], OFFERS[oid]
    s = 1 if fmt == 'popup' else 1.7
    eyebrow = f'<div class="abs center-x eyebrow" style="{g["eyebrow"]}">1ST BIRTHDAY CREAM × VITA C GLUTAGLOW AMPOULE</div>' if g['eyebrow'] else ''
    return f'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width={g["W"]}">
<title>UNI&amp;CORE Christmas Ampoule Gift {oid.upper()} {fmt} {g["W"]}×{g["H"]}</title>
<link rel="stylesheet" href="../src/base.css">
<link rel="stylesheet" href="../src/xmas.css">
<link rel="stylesheet" href="../src/gift.css">
<style>
  .stage {{ width: {g["W"]}px; height: {g["H"]}px; }}
  .bg {{ {g["bg"]}; background: url(../assets/{g["sq"]}) center / cover; filter: saturate(.85) brightness(.85); }}
  .vignette {{ inset: 0; background:
      radial-gradient(110% 55% at 50% 0%, rgba(7,19,14,.55) 0%, rgba(7,19,14,.7) 50%, rgba(7,19,14,.2) 75%),
      linear-gradient(180deg, rgba(7,19,14,.55) 0%, rgba(7,19,14,.2) 40%, rgba(7,19,14,.35) 62%, rgba(7,19,14,.92) 76%, #07130e 100%); }}
  .grade {{ inset: 0; background:
      radial-gradient(60% 50% at 0% 100%, rgba(16,64,44,.6), rgba(16,64,44,0) 70%),
      radial-gradient(60% 50% at 100% 100%, rgba(16,64,44,.6), rgba(16,64,44,0) 70%),
      radial-gradient(50% 40% at 0% 25%, rgba(120,16,34,.34), rgba(120,16,34,0) 70%),
      radial-gradient(50% 40% at 100% 25%, rgba(120,16,34,.34), rgba(120,16,34,0) 70%); }}
  .frame {{ inset: {g["frame"]}px; border: 1px solid var(--line); }}
  .frame::before, .frame::after {{ content: ""; position: absolute; width: {g["fc"]}px; height: {g["fc"]}px; border: 1px solid var(--gold); }}
  .frame::before {{ left: -4px; top: -4px; border-right: 0; border-bottom: 0; }}
  .frame::after {{ right: -4px; bottom: -4px; border-left: 0; border-top: 0; }}
  .logo {{ left: 50%; color: var(--ivory); }}
  .script.hny {{ color: var(--gold-hi); }}
  .label {{ left: 0; right: 0; display: flex; justify-content: center; align-items: center; font-weight: 600; letter-spacing: .12em; color: var(--gold-hi); }}
  .label i {{ display: block; width: {g["labelw"]}px; height: 1px; background: linear-gradient(90deg, rgba(214,178,118,0), var(--gold)); }}
  .label i.r {{ background: linear-gradient(90deg, var(--gold), rgba(214,178,118,0)); }}
  .k {{ font-weight: 500; color: var(--ivory); letter-spacing: -.02em; }}
  .k b {{ font-weight: 700; color: var(--gold-hi); }}
  .v {{ left: 0; right: 0; display: flex; justify-content: center; align-items: baseline; gap: {round(8*s)}px; font-weight: 700; letter-spacing: -.03em; }}
  .v .n {{ font: 600 {g["vn"]}px/1 "Cormorant", serif; }}
  .v .n small {{ font: 700 {g["vns"]}px/1 "Pretendard", sans-serif; margin-left: 3px; }}
  .glow {{ left: 50%; transform: translate(-50%, -50%); border-radius: 50%; background: radial-gradient(closest-side, rgba(240,205,140,.42), rgba(233,196,128,.1) 55%, rgba(233,196,128,0)); mix-blend-mode: screen; }}
  .floor {{ height: 1px; background: linear-gradient(90deg, rgba(214,178,118,0), rgba(214,178,118,.7), rgba(214,178,118,0)); }}
  .lineup {{ left: 0; right: 0; }}
  .price {{ left: 0; right: 0; display: flex; justify-content: center; align-items: baseline; color: var(--mute); white-space: nowrap; }}
  .price b {{ font: 600 {g["priceb"]}px/1 "Cormorant", serif; color: var(--ivory); margin: 0 2px 0 {round(6*s)}px; }}
  .price s {{ font: 500 {round(g["priceb"]*.7)}px/1 "Cormorant", serif; color: var(--dim); margin-left: {round(8*s)}px; text-decoration-color: var(--gold-hi); }}
  .price .dot {{ color: var(--gold); margin: 0 {round(6*s)}px; }}
  .price .chip {{ align-self: center; margin-left: {round(10*s)}px; font: 700 {round(10.5*s)}px/1 "Inter", sans-serif; letter-spacing: .14em; color: #fff3e6; background: linear-gradient(180deg, #b8283f, #7e1024); box-shadow: inset 0 0 0 1px rgba(240,212,160,.5); padding: {round(5*s)}px {round(7*s)}px; border-radius: 2px; }}
  .gift {{ left: 0; right: 0; display: flex; justify-content: center; align-items: center; gap: {round(10*s)}px; color: var(--mute); }}
  .gift .g {{ font: 700 {round(9.5*s)}px/1 "Inter", sans-serif; letter-spacing: .28em; color: #fff3e6; padding: {round(5*s)}px {round(6*s)}px {round(5*s)}px {round(8*s)}px; background: linear-gradient(180deg, #b8283f, #7e1024); box-shadow: inset 0 0 0 1px rgba(240,212,160,.5); border-radius: 2px; }}
  .gift b {{ color: var(--ivory); font-weight: 600; }}
  .deadline {{ border: 1px solid rgba(214,178,118,.55); border-radius: 999px; display: flex; align-items: center; justify-content: center; gap: {round(12*s)}px; background: linear-gradient(90deg, rgba(214,178,118,.05), rgba(214,178,118,.14), rgba(214,178,118,.05)); }}
  .deadline .kk {{ font-weight: 500; font-size: {round(13*s)}px; color: var(--mute); }}
  .deadline .bar {{ width: 1px; height: {round(14*s)}px; background: rgba(214,178,118,.5); }}
  .deadline .vv {{ font-weight: 700; font-size: {g["dlf"]}px; color: var(--ivory); }}
  .deadline .vv em {{ font-style: normal; color: var(--gold-hi); }}
  .eyebrow {{ font: 600 9px/1 "Inter", sans-serif; letter-spacing: .3em; color: var(--gold); }}
  .bokeh {{ position: absolute; border-radius: 50%; filter: blur(3px); mix-blend-mode: screen; background: radial-gradient(circle at 40% 40%, rgba(255,226,170,.5), rgba(214,170,100,.16) 55%, rgba(214,170,100,0) 72%); }}
  .layer {{ inset: 0; pointer-events: none; }}
</style>
</head>
<body>
<div class="stage" id="stage">
  <div class="abs bg"></div><div class="abs vignette"></div><div class="abs grade"></div>
  <div class="abs layer" id="bokehs"></div>
  <div class="abs layer" id="snow"></div>
  <div class="abs logo" style="{g["logo"]}">{{{{LOGO}}}}</div>
  <div class="abs center-x script hny" style="{g["script"]}">Merry Christmas &amp; Happy New Year</div>
  <div class="abs label" style="{g["label"]}"><i></i><span>연말연시 앰플 증정 이벤트</span><i class="r"></i></div>
  <div class="abs center-x k" style="{g["k"]}">{o["k"]}</div>
  <div class="abs v" style="{g["v"]}">앰플<span class="n gold-text">{o["n"]}<small>개</small></span>증정</div>
  <div class="abs glow" style="{g["glow"]}"></div>
  <div class="abs floor" style="{g["floor"]}"></div>
  {lineups(fmt, oid, g)}
  <div class="abs price" style="{g["price"]}">{o["price"]}{o["chip"]}</div>
  <div class="abs gift" style="{g["gift"]}"><span class="g">GIFT</span><span><b>비타 씨 글루타글로우 수퍼 브라이트닝 앰플</b> 30g</span></div>
  <div class="abs deadline" style="{g["dl"]}"><span class="kk">올해 마지막 혜택</span><span class="bar"></span><span class="vv"><em>12월 31일(목)</em>까지</span></div>
  {eyebrow}
  <div class="abs layer" id="orns"></div>
  <div class="abs layer" id="glints"></div>
  <div class="abs frame"></div>
</div>
<script src="../src/motion.js"></script>
<script src="../src/xmas.js"></script>
<script>
(() => {{
  const D = 8; const el = (id) => document.getElementById(id); const W = {g["W"]}, H = {g["H"]};
  const snow = X.snow(el("snow"), {g["snow"]}, D, 19, {{ min: {1.4*s:.1f}, max: {4.2*s:.1f} }});
  const orns = X.ornaments(el("orns"), {[o_+[0] for o_ in g["orns"]]}, D);
  const gl = X.glints(el("glints"), {g["glints"]}, D);
  [[-0.07, 0.19, 0.27, .45, "red-bokeh"], [0.82, 0.18, 0.23, .4, ""], [0.86, 0.68, 0.27, .3, "green-bokeh"], [-0.09, 0.68, 0.25, .3, ""]].forEach(([x, y, r, a, c]) => {{
    const b = document.createElement("i"); b.className = "bokeh " + c;
    b.style.cssText = `left:${{x * W}}px;top:${{y * H}}px;width:${{r * W}}px;height:${{r * W}}px;opacity:${{a}}`; el("bokehs").appendChild(b); }});
  bootTimeline((t) => {{ snow(t); orns(t); gl(t, 1); }}, D);
}})();
</script>
</body>
</html>
'''
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
for fmt in ('popup', 'thumb'):
    for oid in ('o1', 'o2'):
        fn = f'src/{fmt}_xgift_{oid}.src.html'; open(fn, 'w').write(page(fmt, oid)); print(fn)
