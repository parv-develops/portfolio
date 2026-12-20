/* Supplier Alignment Tracker: dashboard and in-browser matcher. No dependencies. */
(() => {
  const STATUS = [
    { key: "Aligned (validated 1.5°C)", cls: "s-good", color: "var(--st-good)", short: "Aligned" },
    { key: "Check ambition", cls: "s-warn", color: "var(--st-warn)", short: "Check ambition" },
    { key: "Committed only", cls: "s-serious", color: "var(--st-serious)", short: "Committed only" },
    { key: "Commitment removed", cls: "s-critical", color: "var(--st-critical)", short: "Commitment removed" },
    { key: "Evidence needed", cls: "s-unknown", color: "var(--st-unknown)", short: "Evidence needed" },
  ];
  const byKey = Object.fromEntries(STATUS.map(s => [s.key, s]));
  const $ = s => document.querySelector(s);
  const fmt = (n, d = 0) => Number(n).toLocaleString("en-IE", { maximumFractionDigits: d, minimumFractionDigits: d });
  const eur = n => "€" + (n >= 1e6 ? fmt(n / 1e6, 2) + "m" : fmt(n / 1e3, 0) + "k");
  const pct = (x, d = 1) => fmt(x * 100, d) + "%";
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const badge = k => { const s = byKey[k] || STATUS[4]; return `<span class="status ${s.cls}"><i></i>${esc(s.short)}</span>`; };

  const tip = $("#tip");
  const showTip = (e, html) => { tip.innerHTML = html; tip.style.opacity = 1; moveTip(e); };
  const moveTip = e => { const x = Math.min(e.clientX + 14, innerWidth - 300); tip.style.left = x + "px"; tip.style.top = (e.clientY + 14) + "px"; };
  const hideTip = () => { tip.style.opacity = 0; };

  const legend = el => { el.innerHTML = STATUS.map(s => badge(s.key)).join(""); };

  function kpis(s) {
    const gap = Math.max(0, 0.70 - s.aligned_share_emissions);
    $("#kpis").innerHTML = [
      [pct(s.aligned_share_emissions), "of estimated Scope 3 comes from suppliers with validated 1.5°C targets"],
      [pct(s.aligned_share_spend), "of Scope 3 spend is with those suppliers"],
      [`${s.aligned_count} of ${s.suppliers}`, "suppliers aligned on SBTi data alone"],
      [fmt(gap * 100, 1) + " pts", "short of the 70% example milestone for 2035"],
    ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
  }

  function stack(s) {
    const W = 1000, H = 64, total = s.tco2e;
    let x = 0, parts = "";
    STATUS.forEach(st => {
      const v = s.by_status[st.key].tco2e, w = (v / total) * W;
      if (w <= 0) return;
      parts += `<g class="seg" data-k="${esc(st.key)}" data-v="${v}" data-n="${s.by_status[st.key].suppliers}">
        <rect x="${x + 1}" y="0" width="${Math.max(0, w - 2)}" height="${H}" rx="4" fill="${st.color}"></rect>
        ${w > 70 ? `<text x="${x + 10}" y="${H / 2 + 5}" style="fill:#15201c;font-weight:600;font-size:14px">${pct(v / total, 0)}</text>` : ""}
      </g>`;
      x += w;
    });
    $("#stack").innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of estimated Scope 3 by supplier status">${parts}</svg>`;
    $("#stack").querySelectorAll(".seg").forEach(g => {
      g.addEventListener("mousemove", e => showTip(e, `<b>${esc(g.dataset.k)}</b><br>${fmt(g.dataset.v, 1)} tCO2e (${pct(g.dataset.v / total)})<br>${g.dataset.n} supplier(s)`));
      g.addEventListener("mouseleave", hideTip);
    });
    legend($("#legend1"));
  }

  function bars(rows) {
    const top = rows.slice(0, 15), max = top[0].tco2e;
    const L = 230, R = 70, W = 1000, rowH = 30, H = top.length * rowH + 8;
    const plot = W - L - R;
    const g = top.map((r, i) => {
      const y = i * rowH + 4, w = Math.max(2, (r.tco2e / max) * plot), st = byKey[r.alignment_status] || STATUS[4];
      return `<g class="bar" data-i="${i}">
        <rect x="0" y="${y - 2}" width="${W}" height="${rowH}" fill="transparent"></rect>
        <text class="lbl" x="${L - 12}" y="${y + 17}" text-anchor="end">${esc(r.supplier_entity)}${r.fictional_supplier ? " *" : ""}</text>
        <rect x="${L}" y="${y + 4}" width="${w}" height="${rowH - 12}" rx="4" fill="${st.color}"></rect>
        <text x="${L + w + 8}" y="${y + 17}">${fmt(r.tco2e, 0)}</text>
      </g>`;
    }).join("");
    $("#bars").innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Top 15 suppliers by estimated emissions">${g}</svg>
      <p class="small muted">* Fictional small supplier invented for the demo.</p>`;
    $("#bars").querySelectorAll(".bar").forEach(el => {
      const r = top[+el.dataset.i];
      el.addEventListener("mousemove", e => showTip(e, `<b>${esc(r.supplier_entity)}</b><br>${fmt(r.tco2e, 1)} tCO2e · ${eur(r.spend_eur)} spend<br>${esc(r.scope3_category)}<br><br>${esc(r.alignment_status)}: ${esc(r.status_reason)}`));
      el.addEventListener("mouseleave", hideTip);
    });
    legend($("#legend2"));
  }

  function engagement(rows) {
    $("#engage tbody").innerHTML = rows.map(r =>
      `<tr><td>${esc(r.supplier_entity)}</td><td>${badge(r.alignment_status)}</td><td class="num">${fmt(r.tco2e, 0)}</td><td class="num">${pct(r.share_of_scope3_spend_based)}</td><td class="small">${esc(r.next_action)}</td></tr>`).join("");
  }

  function quality(p) {
    const c = {};
    p.issues.forEach(i => { c[i.check] = (c[i.check] || 0) + 1; });
    $("#dq").innerHTML = [
      [p.summary.issues_logged, "changes logged, each tied to a document ID"],
      [c["missing GL"] || 0, "missing GL categories filled from supplier history"],
      [c["duplicate"] || 0, "duplicate invoice lines removed"],
      [c["credit note"] || 0, "credit notes netted against spend"],
    ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
    $("#review tbody").innerHTML = p.review.map(r => r.queue === "possible duplicate supplier"
      ? `<tr><td>"${esc(r.ap_name)}"</td><td>Looks like "${esc(r.closest_entity_key)}" (similarity ${r.similarity}) but not close enough to merge automatically.</td></tr>`
      : `<tr><td>${esc(r.supplier_entity)}</td><td>Closest SBTi name was "${esc(r.sbti_company_name)}" (score ${r.match_score}). Not counted until a person confirms.</td></tr>`).join("");
  }

  /* ---------- in-browser matcher ---------- */
  const LEGAL = new Set("LTD LIMITED DAC INC BV SARL LLP PLC AG PTY UNLIMITED COMPANY CO CORP CORPORATION SA NV GMBH LLC T A S".split(" "));
  const GENERIC = new Set("IRELAND EMEA INTERNATIONAL OPERATIONS WORLDWIDE HOTELS GROUP HOLDINGS NEDERLAND NETHERLANDS THE DESIGNATED ACTIVITY DISTRIBUTION SPECIALIST SYSTEMS SOFTWARE COMPUTING TECHNOLOGY EXPRESS".split(" "));
  const norm = (s, strip) => String(s).toUpperCase().replace(/&/g, " AND ").replace(/\.COM\b/g, "").replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/).filter(t => t && !LEGAL.has(t) && !(strip && GENERIC.has(t))).join(" ");
  const sortTok = s => s.split(" ").sort().join(" ");
  function ratio(a, b) { // indel similarity, same idea as rapidfuzz.ratio
    if (!a.length && !b.length) return 100;
    const m = a.length, n = b.length; let prev = new Array(n + 1).fill(0);
    for (let i = 1; i <= m; i++) { const cur = [0]; for (let j = 1; j <= n; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]); prev = cur; }
    return (200 * prev[n]) / (m + n);
  }
  let DB = null, INDEX = null;
  async function loadDB() {
    if (DB) return;
    const j = await (await fetch("data/sbti_companies.json")).json();
    DB = j.rows.map(r => ({ name: r[0], loc: r[1], st: r[2], cls: r[3], yr: r[4], nz: r[5], key: sortTok(norm(r[0], false)), keyS: sortTok(norm(r[0], true)) }));
    INDEX = new Map();
    DB.forEach((d, i) => new Set((d.key + " " + d.keyS).split(" ")).forEach(t => { if (t.length > 1) { if (!INDEX.has(t)) INDEX.set(t, []); INDEX.get(t).push(i); } }));
  }
  function best(name) {
    const q = sortTok(norm(name, false)), qS = sortTok(norm(name, true));
    const cands = new Set(); (q + " " + qS).split(" ").forEach(t => (INDEX.get(t) || []).forEach(i => cands.add(i)));
    let top = null, score = 0;
    cands.forEach(i => { const s = Math.max(ratio(q, DB[i].key), qS ? ratio(qS, DB[i].keyS) - 1 : 0); if (s > score) { score = s; top = DB[i]; } });
    return [top, score];
  }
  function classify(hit, score) {
    if (!hit || score < 85) return ["Evidence needed", "Not found in SBTi data. Check the supplier's own published targets."];
    if (score < 93) return ["Evidence needed", `Borderline match to "${hit.name}" (${score.toFixed(0)}). Confirm before counting.`];
    const yr = parseInt((hit.yr.match(/\d{4}/) || [])[0]);
    if (hit.st === "V") {
      if (yr && yr < 2026) return ["Check ambition", `Validated target year ${yr} has passed.`];
      if (hit.cls.startsWith("1.5")) return ["Aligned (validated 1.5°C)", `Validated ${hit.cls} target to ${yr || "?"} (${hit.name}).`];
      return ["Check ambition", `Validated at ${hit.cls} (${hit.name}).`];
    }
    if (hit.st === "C") return ["Committed only", `Committed, not yet validated (${hit.name}).`];
    if (hit.st === "R") return ["Commitment removed", `SBTi commitment removed (${hit.name}).`];
    return ["Evidence needed", "Status unclear."];
  }
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  async function runUser(text) {
    const out = $("#userOut");
    out.innerHTML = `<p class="muted">Matching against 16,335 companies…</p>`;
    await loadDB();
    const rows = parseCSV(text); if (rows.length < 2) { out.innerHTML = `<p class="note warn">That file looks empty.</p>`; return; }
    const head = rows[0].map(h => h.trim().toLowerCase());
    const iS = head.indexOf("supplier"), iV = head.indexOf("spend_eur"), iP = head.indexOf("parent_group");
    if (iS < 0 || iV < 0) { out.innerHTML = `<p class="note warn">I need a <code>supplier</code> column and a <code>spend_eur</code> column.</p>`; return; }
    const res = rows.slice(1, 2001).map(r => {
      const name = (r[iS] || "").trim(), spend = parseFloat(String(r[iV]).replace(/[€,\s]/g, "")) || 0;
      const qName = iP >= 0 && r[iP] && r[iP].trim() ? r[iP].trim() : name;
      const [hit, sc] = best(qName);
      const [st, why] = classify(hit, sc);
      return { name, spend, st, why };
    }).filter(r => r.name);
    const tot = res.reduce((a, r) => a + r.spend, 0), al = res.filter(r => r.st === STATUS[0].key).reduce((a, r) => a + r.spend, 0);
    out.innerHTML = `<div class="kpis"><div class="kpi"><div class="v">${pct(tot ? al / tot : 0)}</div><div class="l">of your spend is with suppliers holding validated 1.5°C targets</div></div>
      <div class="kpi"><div class="v">${res.length}</div><div class="l">suppliers checked</div></div></div>
      <div class="panel table-wrap"><table><thead><tr><th>Supplier</th><th class="num">Spend</th><th>Status</th><th>Reason</th></tr></thead><tbody>
      ${res.sort((a, b) => b.spend - a.spend).map(r => `<tr><td>${esc(r.name)}</td><td class="num">${eur(r.spend)}</td><td>${badge(r.st)}</td><td class="small">${esc(r.why)}</td></tr>`).join("")}
      </tbody></table><p class="small muted">Target data: Science Based Targets initiative, retrieved 20 Dec 2026. Name matching only, so check anything marked borderline.</p></div>`;
  }
  const drop = $("#drop"), file = $("#file");
  file.addEventListener("change", () => file.files[0] && file.files[0].text().then(runUser));
  ["dragover", "dragenter"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) f.text().then(runUser); });
  $("#runSample").addEventListener("click", e => { e.preventDefault(); fetch("downloads/template.csv").then(r => r.text()).then(runUser); });

  fetch("data/dashboard_data.json").then(r => r.json()).then(p => {
    kpis(p.summary); stack(p.summary); bars(p.suppliers); engagement(p.engagement); quality(p);
  });
})();
