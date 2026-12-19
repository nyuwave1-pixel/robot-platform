/* Tiny deterministic timeline: render(t) is a pure function of time, so the same code plays live (rAF) and renders frame-exact video. */
(() => {
  const E = {
    lin: (t) => t,
    o3: (t) => 1 - Math.pow(1 - t, 3),
    o5: (t) => 1 - Math.pow(1 - t, 5),
    expo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    back: (t) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    io: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  };
  const seg = (t, a, d) => Math.min(1, Math.max(0, (t - a) / d));
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  /** fade/slide/scale/blur in */
  function reveal(el, t, a, d, o = {}) {
    if (!el) return;
    const { x = 0, y = 24, s = 1, r = 0, blur = 10, e = "o5", base = "" } = o;
    const p = E[e](seg(t, a, d)); const q = Math.min(1, seg(t, a, d) * 1.6);
    el.style.opacity = q;
    el.style.transform = `${base} translate(${x * (1 - p)}px, ${y * (1 - p)}px) scale(${s + (1 - s) * p}) rotate(${r * (1 - p)}deg)`;
    el.style.filter = blur ? `blur(${(blur * (1 - E.o3(seg(t, a, d)))).toFixed(2)}px)` : "";
  }
  /** split text nodes of .split elements into per-character spans (keeps <b> accents) */
  function split(root) {
    $$(".split", root).forEach((el) => {
      const walk = (node) => {
        [...node.childNodes].forEach((n) => {
          if (n.nodeType === 3) {
            const frag = document.createDocumentFragment();
            for (const ch of n.textContent) { const s = document.createElement("span"); s.className = "ch"; s.textContent = ch === " " ? " " : ch; frag.appendChild(s); }
            n.replaceWith(frag);
          } else if (n.nodeType === 1 && n.tagName !== "BR") walk(n);
        });
      };
      walk(el);
    });
  }
  function chars(el, t, a, stagger, d, o) { $$(".ch", el).forEach((c, i) => reveal(c, t, a + i * stagger, d, o)); }
  /** seeded particles that loop seamlessly over D */
  function particles(host, n, D, seed, opt = {}) {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const W = host.clientWidth, H = host.clientHeight; const ps = [];
    for (let i = 0; i < n; i++) {
      const el = document.createElement("i"); el.className = "pt"; host.appendChild(el);
      const size = (opt.min ?? 1.2) + rnd() * ((opt.max ?? 3.4) - (opt.min ?? 1.2));
      el.style.width = el.style.height = size + "px";
      ps.push({ el, x: rnd() * W, y: rnd() * H, k: 1 + Math.floor(rnd() * 2), drift: (rnd() - 0.5) * 30, ph: rnd() * Math.PI * 2, a: 0.35 + rnd() * 0.65, H });
    }
    return (t) => ps.forEach((p) => {
      const f = ((t / D) * p.k) % 1; const y = (p.y - f * (p.H + 40) + p.H + 40) % (p.H + 40) - 20;
      const x = p.x + Math.sin((t / D) * Math.PI * 2 * p.k + p.ph) * p.drift;
      const tw = 0.5 + 0.5 * Math.sin((t / D) * Math.PI * 2 * 3 * p.k + p.ph);
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; p.el.style.opacity = (p.a * (0.35 + 0.65 * tw)).toFixed(3);
    });
  }
  const won = (n) => Math.round(n).toLocaleString("en-US");
  window.M = { E, seg, $, $$, reveal, split, chars, particles, won };
  /** boot: live playback unless ?still=t or capture mode */
  window.bootTimeline = (render, D) => {
    window.__render = render; window.__D = D;
    const q = new URLSearchParams(location.search);
    if (q.has("still")) { render(Number(q.get("still"))); return; }
    if (q.has("capture")) return;
    const t0 = performance.now();
    const loop = (now) => { render(((now - t0) / 1000) % D); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  };
})();
