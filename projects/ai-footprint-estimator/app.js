/* AI Footprint Estimator: calculator over the EcoLogits lookup grid. No dependencies. */
(() => {
  const $ = s => document.querySelector(s);
  const fmt = (n, d = 1) => Number(n).toLocaleString("en-IE", { maximumFractionDigits: d, minimumFractionDigits: d });
  const rng = ([a, b], d = 1) => Math.abs(b - a) < 1e-9 * Math.max(1, b) ? fmt(a, d) : `${fmt(a, d)} to ${fmt(b, d)}`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const DEFAULT_MIX = { "openai/gpt-5.4": 60, "anthropic/claude-sonnet-5-5": 25, "google/gemini-3.5-flash": 15 };
  let G = null;

  function interp(rows, t, m) {
    const p = rows.map(r => r.tokens);
    if (t <= p[0]) return rows[0][m].map(v => v * t / p[0]);
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      if (t <= b.tokens) { const w = (t - a.tokens) / (b.tokens - a.tokens); return [0, 1].map(k => a[m][k] + w * (b[m][k] - a[m][k])); }
    }
    const l = rows[rows.length - 1]; return l[m].map(v => v * t / l.tokens);
  }
  function annual(mix, zone, inp) {
    const n = inp.users * inp.rpd * inp.days, tot = { kwh: [0, 0], kgco2e: [0, 0], water_l: [0, 0] };
    const s = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
    for (const [m, sh] of Object.entries(mix)) {
      if (!sh) continue;
      const rows = G.grid[m][zone], k = n * sh / s;
      for (const met of Object.keys(tot)) { const [lo, hi] = interp(rows, inp.tok, met); tot[met][0] += lo * k; tot[met][1] += hi * k; }
    }
    return { mwh: tot.kwh.map(v => v / 1000), t: tot.kgco2e.map(v => v / 1000), m3: tot.water_l.map(v => v / 1000), n };
  }
  const inputs = () => ({ users: +$("#users").value || 0, rpd: +$("#rpd").value || 0, tok: +$("#tok").value, days: +$("#days").value || 0 });
  const mixNow = () => Object.fromEntries([...document.querySelectorAll("#mix input")].map(i => [i.dataset.m, +i.value]));

  const tip = $("#tip");
  const showTip = (e, h) => { tip.innerHTML = h; tip.style.opacity = 1; tip.style.left = Math.min(e.clientX + 14, innerWidth - 300) + "px"; tip.style.top = (e.clientY + 14) + "px"; };
  const hideTip = () => { tip.style.opacity = 0; };

  function render() {
    const inp = inputs(), zone = $("#zone").value, mix = mixNow();
    document.querySelectorAll("#mix output").forEach(o => { o.value = o.previousElementSibling.value + "%"; });
    const r = annual(mix, zone, inp);
    $("#out").innerHTML = [
      [rng(r.t, 2), "tCO2e per year"],
      [rng(r.mwh, 2), "MWh of electricity per year"],
      [rng(r.m3, 1), "m³ of water per year"],
      [rng(r.t.map(v => inp.users ? v * 1000 / inp.users : 0), 2), "kg CO2e per user per year"],
    ].map(([v, l]) => `<div class="kpi"><div class="v" style="font-size:30px">${v}</div><div class="l">${l}</div></div>`).join("");
    $("#outNote").textContent = `${fmt(r.n, 0)} responses a year. Includes data centre overhead (PUE) and the embodied share of the hardware.`;

    // per-model dot and whisker
    const ms = Object.keys(G.models).map(m => ({ m, name: G.models[m], v: annual({ [m]: 1 }, zone, inp).t }));
    const raw = Math.max(...ms.map(x => x.v[1])) || 1;
    const mag = Math.pow(10, Math.floor(Math.log10(raw / 4))), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => raw / s <= 4);
    const max = Math.ceil(raw / step) * step, dp = Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / mag === 2.5 ? 1 : 0)), W = 1000, L = 250, R = 110, rowH = 34, H = ms.length * rowH + 30, plot = W - L - R;
    const X = v => L + (v / max) * plot;
    const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
    let svg = ticks.map(t => `<line x1="${X(t)}" x2="${X(t)}" y1="0" y2="${H - 24}" stroke="var(--line)"/><text x="${X(t)}" y="${H - 6}" text-anchor="middle">${fmt(t, dp)}</text>`).join("");
    svg += ms.map((x, i) => {
      const y = i * rowH + 18, mid = (x.v[0] + x.v[1]) / 2;
      return `<g class="row" data-i="${i}"><rect x="0" y="${y - 16}" width="${W}" height="${rowH}" fill="transparent"/>
        <text class="lbl" x="${L - 14}" y="${y + 4}" text-anchor="end">${esc(x.name)}</text>
        <line x1="${X(x.v[0])}" x2="${X(x.v[1])}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-width="2"/>
        <line x1="${X(x.v[0])}" x2="${X(x.v[0])}" y1="${y - 6}" y2="${y + 6}" stroke="var(--accent)" stroke-width="2"/>
        <line x1="${X(x.v[1])}" x2="${X(x.v[1])}" y1="${y - 6}" y2="${y + 6}" stroke="var(--accent)" stroke-width="2"/>
        <circle cx="${X(mid)}" cy="${y}" r="5.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>
        <text x="${X(x.v[1]) + 10}" y="${y + 4}">${rng(x.v, 2)}</text></g>`;
    }).join("");
    $("#models").innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Annual tCO2e by model">${svg}</svg>`;
    $("#models").querySelectorAll(".row").forEach(g => {
      const x = ms[+g.dataset.i];
      g.addEventListener("mousemove", e => showTip(e, `<b>${esc(x.name)}</b><br>${rng(x.v, 2)} tCO2e per year`));
      g.addEventListener("mouseleave", hideTip);
    });

    $("#zones tbody").innerHTML = Object.entries(G.zones).map(([z, name]) => {
      const a = annual(mix, z, inp);
      return `<tr${z === zone ? ' style="font-weight:600"' : ""}><td>${esc(name)}${z === "default" ? " (each provider's own)" : ""}</td><td class="num">${rng(a.t, 2)}</td><td class="num">${rng(a.m3, 1)}</td></tr>`;
    }).join("");
  }

  fetch("data/impact_grid.json").then(r => r.json()).then(g => {
    G = g;
    $("#zone").innerHTML = Object.entries(g.zones).map(([k, v]) => `<option value="${k}">${esc(v)}${k === "default" ? " (mostly USA)" : ""}</option>`).join("");
    $("#mix").innerHTML = Object.entries(g.models).map(([m, n]) =>
      `<label for="mx-${m}">${esc(n)}</label><span></span><input id="mx-${m}" type="range" min="0" max="100" step="5" value="${DEFAULT_MIX[m] || 0}" data-m="${m}"><output></output>`).join("");
    // put each slider under its label in a two-column grid
    $("#mix").style.gridTemplateColumns = "1fr 70px";
    document.querySelectorAll("input, select").forEach(el => el.addEventListener("input", render));
    render();
  });
})();
