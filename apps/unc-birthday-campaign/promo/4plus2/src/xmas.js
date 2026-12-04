/* Christmas layer helpers — all deterministic in t, seamless over D. */
(() => {
  const rng = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
  /** falling snow: each flake completes an integer number of falls per loop */
  function snow(host, n, D, seed, o = {}) {
    const rnd = rng(seed); const W = host.clientWidth, H = host.clientHeight; const ps = [];
    for (let i = 0; i < n; i++) {
      const el = document.createElement("i"); el.className = "sn"; host.appendChild(el);
      const z = rnd(); const size = (o.min ?? 1.4) + z * ((o.max ?? 4.6) - (o.min ?? 1.4));
      el.style.width = el.style.height = size.toFixed(1) + "px";
      if (z > 0.8) el.style.filter = `blur(${((z - 0.8) * 6).toFixed(1)}px)`;
      ps.push({ el, x: rnd() * W, y: rnd() * H, k: z > 0.55 ? 2 : 1, sway: 8 + rnd() * 22, ph: rnd() * 6.283, a: 0.45 + z * 0.5, H });
    }
    return (t) => ps.forEach((p) => {
      const f = ((t / D) * p.k) % 1; const y = ((p.y + f * (p.H + 40)) % (p.H + 40)) - 20;
      const x = p.x + Math.sin((t / D) * 6.283 * p.k * 2 + p.ph) * p.sway;
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; p.el.style.opacity = p.a.toFixed(2);
    });
  }
  /** hanging baubles: [x, top, len, diameter, color, appearAt] — drop in on their string, then swing gently */
  function ornaments(host, specs, D) {
    const os = specs.map(([x, top, len, d, c, a], i) => {
      const el = document.createElement("div"); el.className = `orn ${c}`;
      el.style.cssText = `left:${x - d / 2}px;top:${top}px;width:${d}px`;
      el.innerHTML = `<div class="str" style="height:${len}px"></div><div class="cap" style="width:${(d * 0.3).toFixed(1)}px;height:${(d * 0.16).toFixed(1)}px"></div><div class="ball" style="width:${d}px;height:${d}px"></div>`;
      host.appendChild(el); return { el, a, amp: 2.2 + (i % 3) * 0.9, ph: i * 1.7, len };
    });
    return (t) => os.forEach((o) => {
      const p = Math.min(1, Math.max(0, (t - o.a) / 1.2)); const e = 1 - Math.pow(1 - p, 4);
      const settle = Math.sin(p * Math.PI * 3) * (1 - p) * 9; // little bounce at the end of the drop
      const sw = o.amp * Math.sin((t / D) * 6.283 * 2 + o.ph);
      o.el.style.opacity = Math.min(1, p * 2).toFixed(2);
      o.el.style.transform = `translateY(${(-(o.len + 40) * (1 - e)).toFixed(1)}px) rotate(${(sw + settle).toFixed(2)}deg)`;
    });
  }
  /** four-point star glints: [x, y, size, phase] */
  function glints(host, specs, D) {
    const gs = specs.map(([x, y, s, ph]) => { const g = document.createElement("div"); g.className = "glint"; g.style.cssText = `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px`; g.innerHTML = "<i></i>"; host.appendChild(g); return { g, ph }; });
    return (t, gate = 1) => gs.forEach(({ g, ph }) => {
      const c = ((t / D) * 2 + ph) % 1; const v = c < 0.22 ? Math.sin((c / 0.22) * Math.PI) : 0;
      g.style.opacity = (v * gate).toFixed(3); g.style.transform = `scale(${(0.4 + v * 0.8).toFixed(3)}) rotate(${(c * 90).toFixed(1)}deg)`;
    });
  }
  /** fine line snowflake SVG */
  function flakeSVG(stroke = "#f4efe7", w = 1.4) {
    let arms = "";
    for (let i = 0; i < 6; i++) arms += `<g transform="rotate(${i * 60} 50 50)"><line x1="50" y1="50" x2="50" y2="6"/><line x1="50" y1="22" x2="40" y2="13"/><line x1="50" y1="22" x2="60" y2="13"/><line x1="50" y1="34" x2="43" y2="27"/><line x1="50" y1="34" x2="57" y2="27"/></g>`;
    return `<svg viewBox="0 0 100 100" fill="none" stroke="${stroke}" stroke-width="${w * 2}" stroke-linecap="round">${arms}<circle cx="50" cy="50" r="4"/></svg>`;
  }
  function flakes(host, specs, D) {
    const fs = specs.map(([x, y, s, a, color]) => { const f = document.createElement("div"); f.className = "flake"; f.style.cssText = `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px`; f.innerHTML = flakeSVG(color || "#e9cf98", 1.2); host.appendChild(f); return { f, a }; });
    return (t, gate = 1) => fs.forEach(({ f, a }, i) => {
      f.style.opacity = (a * gate * (0.75 + 0.25 * Math.sin((t / D) * 6.283 * 2 + i))).toFixed(3);
      f.style.transform = `rotate(${((t / D) * (i % 2 ? 60 : -60)).toFixed(2)}deg)`;
    });
  }
  window.X = { snow, ornaments, glints, flakes };
})();
