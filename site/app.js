"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fmt = (v, d = 0) => (v === null || v === undefined || isNaN(v) ? "-" : Number(v).toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v, d = 2) => (v === null || v === undefined || isNaN(v) ? "-" : (v >= 0 ? "+" : "") + (v * 100).toFixed(d) + "%");
const cls = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* 공개판(GitHub Pages): 서버 대신 미리 내보낸 data/*.json 을 읽음 */
const STATIC = !!window.JONGSAN_STATIC;
let SIDX = null;
async function getJSON(p) {
  const r = await fetch(p, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 404 ? "공개판에 없는 자료예요(후보군 종목·최근 기준일만 담겨 있어요)" : r.statusText);
  return r.json();
}
async function staticApi(path) {
  const u = new URL(path, location.href), q = Object.fromEntries(u.searchParams), p = u.pathname.split("/").pop();
  SIDX = SIDX || await getJSON("./data/index.json");
  if (p === "watchlist") return getJSON(`./data/watch/${q.date || SIDX.latest}.json`);
  if (p === "chart") {
    const ch = await getJSON(`./data/chart/${q.code}.json`);
    const rows = ch.bars.rows.filter((r) => !q.date || r[0].replace(/-/g, "") <= q.date).slice(-160);
    const w = (WATCH && WATCH.rows.find((x) => x.code === q.code)) || (HALL && (HALL.rows.find((x) => x.code === q.code) || {}).now);
    return { ...ch, bars: { ...ch.bars, rows }, cycle: { lines: (w && w.lines) || {} } };
  }
  if (p === "hall") return getJSON("./data/hall.json");
  if (p === "book") return getJSON("./data/book.json");
  if (p === "tchart") return getJSON(`./data/tchart/${q.code}.json`);
  if (p === "methods") return getJSON("./data/methods.json");
  if (p === "suggest") {
    const k = (q.q || "").replace(/\s/g, "").toLowerCase();
    return k ? Object.entries(SIDX.names).filter(([, n]) => n.replace(/\s/g, "").toLowerCase().includes(k)).slice(0, 10).map(([code, name]) => ({ code, name })) : [];
  }
  if (p === "journal") {
    const s = (q.q || "").trim(), hit = Object.entries(SIDX.names).find(([c, n]) => c === s || n === s);
    if (!hit) throw new Error(`공개판에는 후보군 종목만 있어요: ${s}`);
    const j = await getJSON(`./data/journal/${hit[0]}.json`);
    const days = { "1m": 31, "3m": 92, "6m": 183 }[q.period];
    if (!days) return j;
    const e = new Date(j.end.slice(0, 4), j.end.slice(4, 6) - 1, j.end.slice(6));
    const st = new Date(e - days * 864e5), start = st.toISOString().slice(0, 10), view = new Date(st - 30 * 864e5).toISOString().slice(0, 10);
    const trades = j.trades.filter((t) => t.date >= start);
    const summary = [...new Set(trades.map((t) => t.tech))].map((tech) => {
      const r = trades.filter((t) => t.tech === tech).map((t) => t.ret);
      return { tech, n: r.length, avg: r.reduce((a, b) => a + b, 0) / r.length, win: r.filter((x) => x > 0).length / r.length, worst: Math.min(...r), total: r.reduce((a, b) => a + b, 0) };
    });
    return { ...j, start: start.replace(/-/g, ""), trades, summary, setups: j.setups.filter((x) => x.arm >= start), bars: { ...j.bars, rows: j.bars.rows.filter((r) => r[0] >= view) } };
  }
  throw new Error("공개판에서는 5분봉을 볼 수 없어요");
}

async function api(path) {
  if (STATIC) return staticApi(path);
  const r = await fetch(path, { cache: "no-store" });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || r.statusText);
  return j;
}

const LINE_LABEL = { K2: "K2 0.5선(대장)", K3: "K3 15일선", K3_add: "K3 추매선", K3_stop: "K3 손절선(-5%)", K4: "K4 20일선", K5_2: "K5-2 엔벨 하단", SR_R1: "SR R1", SR_R2: "SR R2", K2p: "K2+ 0.5선" };
const LINE_COLOR = { K2: "#ffb347", K3: "#4ed6a4", K3_add: "#4ed6a4", K3_stop: "#ff6b73", K4: "#c58cff", K5_2: "#8a98a3", SR_R1: "#ff8ad8", SR_R2: "#ff8ad8", K2p: "#4fd1ff" };

/* ------------------------------------------------------------ 차트(SVG) */
function drawChart(el, bars, opt = {}) {
  const W = el.clientWidth || 800, H = el.clientHeight || 300;
  const rows = bars.rows; const c = Object.fromEntries(bars.cols.map((k, i) => [k, i]));
  if (!rows.length) { el.innerHTML = '<div class="empty">자료 없음</div>'; return; }
  const padL = 8, padR = 70, padT = 18, volH = Math.round(H * 0.18), padB = 20;
  const ph = H - padT - padB - volH - 6;
  const n = rows.length, xw = (W - padL - padR) / n;
  const keys = ["l", "h", ...(opt.lines || [])];
  let lo = Infinity, hi = -Infinity;
  rows.forEach((r) => { lo = Math.min(lo, r[c.l]); hi = Math.max(hi, r[c.h]); (opt.lines || []).forEach((k) => { const v = r[c[k]]; if (v != null && v > r[c.l] * 0.6 && v < r[c.h] * 1.6) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
  (opt.hlines || []).forEach((h) => { if (h.y > lo * 0.7) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } });
  const logScale = hi / Math.max(lo, 1e-9) > 2.5;  // 큰 폭으로 움직인 구간은 로그 눈금
  const tf = logScale ? (v) => Math.log(Math.max(v, 1e-9)) : (v) => v;
  let tlo = tf(lo), thi = tf(hi); const pad = (thi - tlo) * 0.05; tlo -= pad; thi += pad;
  const y = (v) => padT + (thi - tf(v)) / (thi - tlo) * ph;
  const inv = logScale ? (t) => Math.exp(t) : (t) => t;
  const x = (i) => padL + i * xw + xw / 2;
  const vmax = Math.max(...rows.map((r) => r[c.tv] || 0)) || 1;
  const vy0 = H - padB, vy = (v) => vy0 - (v / vmax) * volH;
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  // md 등장일 띠
  if (opt.mdDays) rows.forEach((r, i) => { if (opt.mdDays.has(r[0])) s += `<rect x="${x(i) - xw / 2}" y="${padT}" width="${xw}" height="${ph}" fill="rgba(244,185,66,.13)"/>`; });
  // 격자·가격축
  for (let k = 0; k <= 4; k++) { const v = inv(tlo + (thi - tlo) * k / 4), yy = y(v); s += `<line x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}" stroke="#1e2a33"/><text x="${W - padR + 4}" y="${yy + 4}" fill="#66757f" font-size="10">${fmt(v)}</text>`; }
  // 날짜축
  const step = Math.max(1, Math.round(n / 8));
  for (let i = 0; i < n; i += step) s += `<text x="${x(i)}" y="${H - 5}" fill="#66757f" font-size="10" text-anchor="middle">${rows[i][0].slice(2)}</text>`;
  // 이평선
  const lc = { ma3: "#f4b942", ma15: "#4ed6a4", ma20: "#c58cff", env_u: "#8a98a3", env_l: "#8a98a3", ich120: "#b98455" };
  (opt.lines || []).forEach((k) => {
    let d = ""; rows.forEach((r, i) => { const v = r[c[k]]; if (v == null) return; d += (d ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); });
    s += `<path d="${d}" fill="none" stroke="${lc[k] || "#888"}" stroke-width="1.1" ${k.startsWith("env") ? 'stroke-dasharray="4 3"' : ""} opacity=".9"/>`;
  });
  // 캔들·거래대금
  rows.forEach((r, i) => {
    const up = r[c.c] >= r[c.o], col = up ? "#ff5d64" : "#4f9bff";
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(r[c.h])}" y2="${y(r[c.l])}" stroke="${col}"/>`;
    const top = y(Math.max(r[c.o], r[c.c])), bh = Math.max(1, Math.abs(y(r[c.o]) - y(r[c.c])));
    s += `<rect x="${x(i) - Math.max(1, xw * 0.35)}" y="${top}" width="${Math.max(1.5, xw * 0.7)}" height="${bh}" fill="${col}"/>`;
    s += `<rect x="${x(i) - Math.max(1, xw * 0.35)}" y="${vy(r[c.tv] || 0)}" width="${Math.max(1.5, xw * 0.7)}" height="${vy0 - vy(r[c.tv] || 0)}" fill="${col}" opacity=".55"/>`;
  });
  // 500억 기준선
  if (500e8 < vmax) s += `<line x1="${padL}" x2="${W - padR}" y1="${vy(500e8)}" y2="${vy(500e8)}" stroke="#ff6b73" stroke-dasharray="3 3" opacity=".7"/><text x="${W - padR + 4}" y="${vy(500e8) + 3}" fill="#ff6b73" font-size="9">500억</text>`;
  // 주문선
  (opt.hlines || []).forEach((h) => {
    const yy = y(h.y); s += `<line x1="${h.full ? padL : x(Math.max(0, n - 12))}" x2="${W - padR}" y1="${yy}" y2="${yy}" stroke="${h.color}" stroke-width="1.6" ${h.dash ? 'stroke-dasharray="5 3"' : ""}/>`;
    s += `<text x="${W - padR + 4}" y="${yy - 2}" fill="${h.color}" font-size="10">${esc(h.label)}</text><text x="${W - padR + 4}" y="${yy + 9}" fill="${h.color}" font-size="10">${fmt(h.y)}</text>`;
  });
  // 매수·매도 표시
  const idx = Object.fromEntries(rows.map((r, i) => [r[0], i]));
  (opt.marks || []).forEach((m) => {
    const i = idx[m.date]; if (i === undefined) return;
    if (m.type === "buy") s += `<text x="${x(i)}" y="${y(m.price) + 14}" fill="#ff5d64" font-size="12" text-anchor="middle">▲</text><text x="${x(i)}" y="${y(m.price) + 25}" fill="#ffb3b7" font-size="9" text-anchor="middle">${esc(m.label)}</text>`;
    else s += `<text x="${x(i)}" y="${y(m.price) - 5}" fill="#4f9bff" font-size="12" text-anchor="middle">▼</text>`;
  });
  s += `<text id="tip" x="${padL + 4}" y="12" fill="#91a0aa" font-size="11"></text>`;
  s += `<rect x="${padL}" y="0" width="${W - padL - padR}" height="${H}" fill="transparent" class="hit"/></svg>`;
  el.innerHTML = s;
  const svg = $("svg", el), tip = $("#tip", el);
  svg.addEventListener("mousemove", (ev) => {
    const b = svg.getBoundingClientRect(); const px = (ev.clientX - b.left) * (W / b.width);
    const i = Math.min(n - 1, Math.max(0, Math.floor((px - padL) / xw))); const r = rows[i];
    const chg = i > 0 ? r[c.c] / rows[i - 1][c.c] - 1 : 0;
    tip.textContent = `${r[0]}  시 ${fmt(r[c.o])}  고 ${fmt(r[c.h])}  저 ${fmt(r[c.l])}  종 ${fmt(r[c.c])} (${pct(chg)})  대금 ${fmt((r[c.tv] || 0) / 1e8)}억`;
  });
}

/* ------------------------------------------------------------ 탭 */
$$(".tab").forEach((b) => b.addEventListener("click", () => {
  $$(".tab").forEach((x) => x.classList.toggle("active", x === b));
  $$(".tab-page").forEach((p) => (p.hidden = p.id !== "tab-" + b.dataset.tab));
}));

/* ------------------------------------------------------------ 후보군 */
let WATCH = null, SEL = null;
async function loadWatch(date, refresh = false) {
  $("#tab-watch").classList.add("loading"); $("#watchInfo").textContent = refresh ? "새 자료 읽는 중…" : "계산 중…";
  try {
    const qs = new URLSearchParams(); if (date) qs.set("date", date); if (refresh) qs.set("refresh", "1");
    WATCH = await api("/api/watchlist?" + qs);
    const sel = $("#watchDate");
    if (refresh) sel.innerHTML = "";
    if (!sel.options.length) WATCH.md_dates.slice().reverse().forEach((d) => sel.add(new Option(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, d)));
    sel.value = WATCH.date;
    renderWatch();
  } catch (e) { $("#watchInfo").innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $("#tab-watch").classList.remove("loading");
}
function lineText(lines) {
  return Object.entries(lines || {}).map(([k, v]) => `${LINE_LABEL[k] || k} <b>${fmt(v)}</b>`).join(" · ");
}
function renderWatch() {
  const f = $("#watchFilter").value, q = $("#watchSearch").value.trim();
  const rows = WATCH.rows.filter((r) => (f === "all" || r.todo !== "관찰") && (!q || (r.name + r.group).includes(q)));
  const act = WATCH.rows.filter((r) => r.todo !== "관찰").length;
  $("#watchInfo").textContent = `후보군 ${WATCH.n_pool}종목 · 매매 단계 ${act}종목 · 표시 ${rows.length}`;
  const tierCls = { 시장중심주: "k500", "1등주": "core", "2등주": "", "3등주이하": "" };
  const gcount = {}, gbest = {};
  rows.forEach((r) => {
    gcount[r.group] = (gcount[r.group] || 0) + 1;
    const g = gbest[r.group] || [9, 0];
    gbest[r.group] = [Math.min(g[0], r.rank), Math.max(g[1], r.max_tv)];
  });
  // 보이는 종목 기준: 테마는 가장 강한 등급 → 최대 거래대금 순, 테마 안은 등급 → 대장 날 수 → 최대 거래대금 순
  rows.sort((a, b) => gbest[a.group][0] - gbest[b.group][0] || gbest[b.group][1] - gbest[a.group][1] || a.group.localeCompare(b.group)
    || a.rank - b.rank || b.lead_cnt - a.lead_cnt || b.max_tv - a.max_tv);
  // 매수 순서: 서버가 붙인 prio_no(지정가는 가까운 선 먼저, 종가판단은 그 뒤) 순, 주문 후보가 없는 종목은 뒤(테마 순 유지)
  const byPrio = $("#watchSort").value === "prio";
  if (byPrio) {
    const pn = (r) => (r.prio_no == null ? 1e9 : r.prio_no);
    rows.sort((a, b) => pn(a) - pn(b));
  }
  let prevG = null;
  $("#watchTable tbody").innerHTML = rows.map((r) => {
    const head = !byPrio && r.group !== prevG ? `<tr class="ghead"><td colspan="11">${esc(r.group.replace(/^개별:/, "개별 · "))} <span class="lines">${gcount[r.group]}종목</span></td></tr>` : "";
    prevG = r.group;
    return head + `
    <tr class="row ${SEL === r.code ? "sel" : ""}" data-code="${r.code}">
      <td class="num">${r.prio_no == null ? "-" : `<b>${r.prio_no}</b><div class="lines">${esc(r.buy_tech || "")}</div>`}</td>
      <td><b>${esc(r.name)}</b><div class="lines">대장 ${r.lead_cnt}일 · 최근 ${esc(r.last_tier || "-")}${r.in_md_today ? " · 오늘 md" : ""}${byPrio ? ` · ${esc(r.group.replace(/^개별:/, "개별 · "))}` : ""}</div></td>
      <td><span class="pill ${tierCls[r.best_tier] || ""}">${esc(r.best_tier)}</span> <span class="pill ${r.grade === "핵심" ? "core" : ""}">${esc(r.grade)}</span></td>
      <td>${r.kind ? `<span class="pill ${r.kind === "500억" ? "k500" : "k150"}">${r.kind}</span>` : ""}</td>
      <td class="stage">${r.leader ? '<span class="pill k500">대장 모드</span> ' : ""}${esc(r.stage)}</td>
      <td class="todo ${r.todo === "관찰" ? "wait" : ""}">${esc(r.todo)}</td>
      <td class="lines">${lineText(r.lines)}</td>
      <td class="num">${r.buy_weight == null ? "-" : `<b>${(r.buy_weight * 100).toFixed(1)}%</b>${(r.orders || []).length > 1 ? `<div class="lines">${r.orders.map((o) => `${esc(o.tech)} ${(o.weight * 100).toFixed(1)}%`).join(" · ")}</div>` : ""}${r.orders && r.orders[0] && r.orders[0].half ? '<div class="lines">직전 신호 +3%↑ 절반</div>' : ""}`}</td>
      <td class="num">${fmt(r.close)}</td><td class="num ${cls(r.chg)}">${pct(r.chg, 1)}</td><td class="num">${fmt(r.tv)}억</td>
    </tr>`;
  }).join("");
  $$("#watchTable tr.row").forEach((tr) => tr.addEventListener("click", () => showSide(tr.dataset.code)));
}
async function showSide(code) {
  SEL = code; renderWatch();
  const r = WATCH.rows.find((x) => x.code === code);
  const side = $("#watchSide");
  side.innerHTML = `<h3>${esc(r.name)} <span class="pill ${r.grade === "핵심" ? "core" : ""}">${esc(r.grade)}</span> ${r.kind ? `<span class="pill ${r.kind === "500억" ? "k500" : "k150"}">${r.kind} 셋업</span>` : ""}</h3>
    <div class="sub">${esc(r.group)} · ${esc(r.zone)} · 셋업 ${esc(r.arm || "-")}${r.tv5 ? ` (5일 ${fmt(r.tv5)}억)` : ""} · 처음 편입 ${esc(r.first)} · 마지막 편입 ${esc(r.last_md)}</div>
    <div class="stage">${esc(r.stage)} → <span class="todo">${esc(r.todo)}</span></div>
    <div id="sideChart" class="chart"></div>
    <div class="order">${Object.entries(r.lines || {}).map(([k, v]) => `<span class="k">${LINE_LABEL[k] || k}</span><b>${fmt(v)}</b><span class="${cls(v / r.close - 1)}">${pct(v / r.close - 1, 1)}</span>`).join("") || '<span class="k">다음 거래일 지정가 없음</span>'}</div>
    <div style="margin-top:10px"><button class="ghost" id="toJournal">이 종목 매매일지 보기 ↗</button></div>`;
  $("#toJournal").onclick = () => { $("#jStock").value = r.name; $$(".tab")[2].click(); runJournal(); };
  try {
    const ch = await api(`/api/chart?code=${code}&date=${WATCH.date}`);
    const hl = Object.entries(ch.cycle.lines || {}).map(([k, v]) => ({ y: v, label: LINE_LABEL[k] || k, color: LINE_COLOR[k] || "#ccc", dash: k === "K3_add" }));
    drawChart($("#sideChart"), ch.bars, { lines: ["ma3", "ma15", "ma20", "env_u", "env_l", "ich120"], hlines: hl, mdDays: new Set(ch.md_days) });
  } catch (e) { $("#sideChart").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
$("#watchDate").addEventListener("change", (e) => loadWatch(e.target.value));
$("#watchRefresh").addEventListener("click", () => loadWatch(null, true));
$("#watchFilter").addEventListener("change", renderWatch);
$("#watchSort").addEventListener("change", renderWatch);
$("#watchSearch").addEventListener("input", renderWatch);

/* ------------------------------------------------------------ 매매일지 */
let JR = null;
$("#jPeriod").addEventListener("change", () => { const c = $("#jPeriod").value === "custom"; $("#jStart").disabled = !c; $("#jEnd").disabled = !c; });
$("#jPeriod").dispatchEvent(new Event("change"));
let sugT = null;
$("#jStock").addEventListener("input", () => {
  clearTimeout(sugT); sugT = setTimeout(async () => {
    try { const s = await api("/api/suggest?q=" + encodeURIComponent($("#jStock").value)); $("#jSuggest").innerHTML = s.map((x) => `<option value="${esc(x.name)}">${x.code}</option>`).join(""); } catch (e) { /* 무시 */ }
  }, 200);
});
$("#journalForm").addEventListener("submit", (e) => { e.preventDefault(); runJournal(); });
async function runJournal() {
  const p = $("#jPeriod").value, qs = new URLSearchParams({ q: $("#jStock").value.trim() });
  if (p === "custom") { if ($("#jStart").value) qs.set("start", $("#jStart").value.replace(/-/g, "")); if ($("#jEnd").value) qs.set("end", $("#jEnd").value.replace(/-/g, "")); }
  else qs.set("period", p);
  $("#jInfo").textContent = "자료 받는 중…"; $("#tab-journal").classList.add("loading");
  try { JR = await api("/api/journal?" + qs); renderJournal(); }
  catch (e) { $("#jInfo").innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  $("#tab-journal").classList.remove("loading");
}
function renderJournal() {
  $("#jBody").hidden = false;
  const tr = JR.trades, s = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`;
  $("#jInfo").textContent = `${JR.name}(${JR.code}) · ${s(JR.start)} ~ ${s(JR.end)} · 자료: ${JR.src} (첫 봉 ${JR.first_bar})`;
  const tot = tr.reduce((a, t) => a + t.ret * (t.weight || 1), 0);
  const win = tr.filter((t) => t.ret > 0).length;
  const sum = JR.summary.map((g) => `<div class="metric"><div class="t">${esc(g.tech)} · ${g.n}건</div><div class="v ${cls(g.avg)}">${pct(g.avg)}</div><div class="s">승률 ${(g.win * 100).toFixed(0)}% · 최악 ${pct(g.worst, 1)} · 합계 ${pct(g.total, 1)}</div></div>`).join("");
  $("#jMetrics").innerHTML = `<div class="metric"><div class="t">전체 매매</div><div class="v">${tr.length}건</div><div class="s">승률 ${tr.length ? ((win / tr.length) * 100).toFixed(0) : 0}% · 비중 반영 합계 ${pct(tot, 1)}</div></div>
    <div class="metric"><div class="t">셋업</div><div class="v">${JR.setups.length}회</div><div class="s">500억 ${JR.setups.filter((x) => x.kind === "500억").length} · 150억 ${JR.setups.filter((x) => x.kind === "150억").length}</div></div>${sum}`;
  // 차트
  const marks = [];
  tr.forEach((t) => { marks.push({ date: t.date, type: "buy", price: t.entry, label: t.tech }); if (t.exit_date) marks.push({ date: t.exit_date, type: "sell", price: t.exit || t.entry }); });
  drawChart($("#jChart"), JR.bars, { lines: ["ma3", "ma15", "ma20", "env_u", "env_l", "ich120"], marks, mdDays: new Set(JR.md_days) });
  // 셋업
  $("#jSetups").innerHTML = JR.setups.length ? `<div class="setup-list">${JR.setups.map((x) => `<div class="s"><span class="pill ${x.kind === "500억" ? "k500" : "k150"}">${x.kind}</span> <b>${x.start} ~ ${x.arm}</b> 5일 거래대금 ${fmt(x.tv5)}억 · ${x.z1 ? "1구간" : "2구간"}에서 시작 · ${x.events.map((e) => `${e.tech} ${e.date.slice(5)} ${fmt(e.px)}`).join(" → ") || "아직 눌림 없음"}${x.reset ? ` · <span class="err">리셋 ${x.reset}</span>` : ""}</div>`).join("")}</div>` : '<div class="empty">이 구간에는 셋업이 없어요.</div>';
  // 기법 선택
  const techs = [...new Set(tr.map((t) => t.tech))];
  $("#jTech").innerHTML = '<option value="">전체</option>' + techs.map((t) => `<option>${t}</option>`).join("");
  renderJTable();
}
function renderJTable() {
  const f = $("#jTech").value;
  const asc = $("#jSort").value === "asc";
  const rows = JR.trades.filter((t) => !f || t.tech === f).slice()
    .sort((a, b) => (asc ? 1 : -1) * (a.date.localeCompare(b.date) || a.tech.localeCompare(b.tech)));
  window.JROWS = rows;
  $("#jTable tbody").innerHTML = rows.map((t, i) => `
    <tr class="row" data-i="${i}"><td>${t.date}</td><td><b>${esc(t.tech)}</b></td>
      <td>${t.kind ? `<span class="pill ${t.kind === "500억" ? "k500" : "k150"}">${t.kind}${t.weight < 1 ? "·절반" : ""}</span>` : ""}</td>
      <td>${esc(t.zone)}</td><td><span class="pill ${t.grade === "핵심" ? "core" : ""}">${esc(t.grade)}</span>${t.leader ? ' <span class="pill k500">대장</span>' : ""}</td>
      <td class="num">${fmt(t.entry)}</td><td>${esc(t.exit_date || "")} ${esc(t.reason)}${t.added ? " · 추매" : ""}</td>
      <td class="num ${cls(t.ret)}"><b>${pct(t.ret)}</b></td><td class="lines">${esc(t.note)}</td></tr>
    <tr class="detail" data-d="${i}" hidden><td colspan="9"><div class="log">${(t.log || []).map(esc).join(" → ")}</div>
      ${t.has_min5 ? `<button class="ghost m5" data-i="${i}">5분봉 보기</button>` : '<span class="lines">5분봉 자료 없음(받아 둔 자료는 9~11월 일부 종목)</span>'}</td></tr>`).join("");
  $$("#jTable tr.row").forEach((r) => r.addEventListener("click", () => { const d = $(`#jTable tr[data-d="${r.dataset.i}"]`); d.hidden = !d.hidden; }));
  $$("#jTable .m5").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const t = window.JROWS[+b.dataset.i]; showMin5(JR.code, t.date, t); }));
}
$("#jTech").addEventListener("change", renderJTable);
$("#jSort").addEventListener("change", renderJTable);
async function showMin5(code, date, t) {
  $("#m5Modal").hidden = false; $("#m5Title").textContent = `5분봉 · ${date} 전후`; $("#m5Chart").innerHTML = '<div class="empty">불러오는 중…</div>';
  try {
    const m = await api(`/api/min5?code=${code}&date=${date}`);
    const rows = m.rows.map((r) => [r[0], r[1], r[2], r[3], r[4], 0]);
    const hl = t ? [{ y: t.entry, label: t.tech + " 매수", color: "#ff5d64", full: true }] : [];
    if (t && t.exit) hl.push({ y: t.exit, label: "청산", color: "#4f9bff", dash: true, full: true });
    drawChart($("#m5Chart"), { cols: ["date", "o", "h", "l", "c", "tv"], rows }, { hlines: hl });
    $("#m5Title").textContent = `5분봉 · ${m.days.join(", ")}` + (t ? ` · ${t.tech} ${t.date} 매수 ${fmt(t.entry)} → ${t.exit_date || ""} ${t.reason} (${pct(t.ret)})` : "");
  } catch (e) { $("#m5Chart").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
$("#m5Close").addEventListener("click", () => ($("#m5Modal").hidden = true));

if (STATIC) {
  // 공개판: 새로고침·긴 기간·직접 입력은 서버가 필요해서 숨김
  $("#watchRefresh").hidden = true;
  [...$("#jPeriod").options].forEach((o) => { if (["3y", "5y", "custom"].includes(o.value)) o.remove(); });
  const sm = $(".brand small"); if (sm) sm.textContent = "공개판 · 시장중심주 사이클";
  getJSON("./data/index.json").then((x) => { SIDX = x; $(".foot").insertAdjacentText("beforeend", ` 저장본 만든 시각 ${x.built}.`); }).catch(() => {});
}
/* ------------------------------------------------------------ 명예의 전당 */
let HALL = null;
async function loadHall() {
  if (HALL) return;
  $("#hallInfo").textContent = "불러오는 중…";
  try {
    HALL = await api("/api/hall");
    const [a, b] = HALL.period, f = (x) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`;
    $("#hallInfo").textContent = `백테스트 기간 중(${f(a)} ~ ${f(b)}, 추천안) 순이익 기여가 큰 종목 · 전체 순이익 ${fmt(HALL.total / 1e4)}만원 · ${HALL.n_codes}종목 중 ${HALL.rows.length}종목`;
    $("#hallTable tbody").innerHTML = HALL.rows.map((r, i) => `
      <tr class="row" data-i="${i}"><td>${i + 1}</td><td><b>${esc(r.name)}</b><div class="lines">${r.first} ~ ${r.last}</div></td>
        <td class="num pos"><b>${fmt(r.pnl / 1e4)}만원</b></td><td class="num">${pct(r.share, 1)}</td><td class="num">${r.n}</td>
        <td class="num">${(r.win * 100).toFixed(0)}%</td><td class="lines">${esc(r.techs)}</td>
        <td class="stage">${esc(r.now.stage || "-")}</td><td class="todo ${r.now.todo === "관찰" ? "wait" : ""}">${esc(r.now.todo || "")}</td></tr>`).join("");
    $$("#hallTable tr.row").forEach((tr) => tr.addEventListener("click", () => showHall(+tr.dataset.i)));
  } catch (e) { $("#hallInfo").innerHTML = `<span class="err">${esc(e.message)}</span>`; }
}
async function showHall(i) {
  const r = HALL.rows[i];
  $$("#hallTable tr.row").forEach((tr) => tr.classList.toggle("sel", +tr.dataset.i === i));
  $("#hallSide").innerHTML = `<h3>${esc(r.name)} <span class="pill core">명예의 전당 #${i + 1}</span></h3>
    <div class="sub">백테스트 기간 중 순이익 ${fmt(r.pnl / 1e4)}만원(전체의 ${pct(r.share, 1)}) · ${r.n}건 · 승률 ${(r.win * 100).toFixed(0)}% · 최고 매매 ${pct(r.best)}</div>
    <div class="stage">지금: ${esc(r.now.stage || "-")} → <span class="todo">${esc(r.now.todo || "")}</span> <span class="lines">(${esc(r.now.last_date || "")} 종가 ${fmt(r.now.close)}, ${pct(r.now.chg, 1)})</span></div>
    <div id="hallChart" class="chart"></div>
    <div class="order">${Object.entries(r.now.lines || {}).map(([k, v]) => `<span class="k">${LINE_LABEL[k] || k}</span><b>${fmt(v)}</b><span class="${cls(v / r.now.close - 1)}">${pct(v / r.now.close - 1, 1)}</span>`).join("") || '<span class="k">다음 거래일 지정가 없음</span>'}</div>
    <div class="log" style="margin-top:10px"><b>백테스트 기간 중 대표 매매</b><br>${r.top_trades.map((t) => `${t.date} → ${t.exit} ${esc(t.tech)} ${pct(t.ret)} (${fmt(t.pnl / 1e4)}만원)`).join("<br>")}</div>
    <div style="margin-top:10px"><button class="ghost" id="hallJournal">매매일지로 보기 ↗</button></div>`;
  $("#hallJournal").onclick = () => { $("#jStock").value = r.name; $("#jPeriod").value = STATIC ? "1y" : "3y"; $("#jPeriod").dispatchEvent(new Event("change")); $$(".tab")[2].click(); runJournal(); };
  try {
    const ch = await api(`/api/chart?code=${r.code}`);
    const hl = Object.entries(ch.cycle.lines || {}).map(([k, v]) => ({ y: v, label: LINE_LABEL[k] || k, color: LINE_COLOR[k] || "#ccc", dash: k.endsWith("stop") || k === "K3_add" }));
    drawChart($("#hallChart"), ch.bars, { lines: ["ma3", "ma15", "ma20", "env_u", "env_l", "ich120"], hlines: hl, mdDays: new Set(ch.md_days) });
  } catch (e) { $("#hallChart").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
$$(".tab")[2].addEventListener("click", loadHall);

/* ------------------------------------------------------------ 매매법 */
let METH = null;
async function loadMethods() {
  if (!METH) {
    try { METH = await api("/api/methods"); } catch (e) { $("#mCards").innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  }
  $("#mCommon tbody").innerHTML = METH.common.map((c) => `<tr><td style="white-space:nowrap"><b>${esc(c.item)}</b></td><td>${esc(c.text)}</td></tr>`).join("");
  const all = $("#mFilter").value === "all";
  const stCls = (s) => (s.startsWith("사용") ? "go" : s.startsWith("조건부") ? "core" : "");
  $("#mCards").innerHTML = METH.methods.filter((m) => all || !m.status.startsWith("제외")).map((m) => `
    <div class="card">
      <div class="card-head"><h3>${esc(m.tech)} <span class="pill ${stCls(m.status)}">${esc(m.status)}</span></h3>
        <span class="lines">${esc(m.chapter)} · 1강 구간 ${esc(m.zone)}</span></div>
      <div class="lines" style="margin-bottom:8px"><b>대상</b> ${esc(m.target)}</div>
      <div class="table-wrap"><table class="grid">
        <thead><tr><th style="width:110px"></th><th>추천안(검증 반영)</th><th>강의 원문</th></tr></thead>
        <tbody>
          <tr><td><b>매수</b></td><td>${esc(m.buy_rec)}</td><td class="lines">${esc(m.buy_lec)}</td></tr>
          <tr><td><b>추가매수</b></td><td>${esc(m.add_rec)}</td><td class="lines">${esc(m.add_lec)}</td></tr>
          <tr><td><b>매도·청산</b></td><td>${esc(m.sell_rec)}</td><td class="lines">${esc(m.sell_lec)}</td></tr>
        </tbody></table></div>
      <div class="lines" style="margin-top:8px"><b>근거</b> ${esc(m.evidence)}</div>
    </div>`).join("");
}
$$(".tab")[4].addEventListener("click", loadMethods);
$("#mFilter").addEventListener("change", loadMethods);

/* ------------------------------------------------------------ 모의 계좌 */
let BOOK = null;
const ymd = (d) => (d ? `${d.slice(4, 6)}/${d.slice(6, 8)}` : "-");
const w1 = (v) => (v == null ? "-" : (v * 100).toFixed(1) + "%");
async function loadBook() {
  if (BOOK) return;
  $("#bookInfo").textContent = "계산 중…(처음엔 1~2분)";
  try { BOOK = await api("/api/book"); } catch (e) { $("#bookInfo").innerHTML = `<span class="err">${esc(e.message)}</span>`; return; }
  const b = BOOK;
  $("#bookInfo").textContent = `${ymd(b.start)}~${ymd(b.last)} · ${b.rule}`;
  $("#bookMetrics").innerHTML = [["평가자산", fmt(b.equity) + "원"], ["수익률", pct(b.ret)], ["현금", fmt(b.cash) + "원"], ["보유", b.hold.length + "종목"],
    ["마지막 거래일", ymd(b.last)]].map(([k, v]) => `<div class="metric"><div class="t">${k}</div><div class="v ${k === "수익률" ? cls(b.ret) : ""}">${v}</div></div>`).join("");
  $("#bookTodayHead").textContent = `${ymd(b.last)} 매수 · 매도`;
  const t = [...b.today.buy, ...b.today.sell];
  $("#bookToday tbody").innerHTML = t.length ? t.map((e) => `<tr><td><span class="pill ${e.kind === "매수" ? "core" : ""}">${e.kind}</span></td><td><b>${esc(e.name)}</b></td><td>${esc(e.tech)}</td>
    <td class="num">${fmt(e.entry)}</td><td class="num">${w1(e.weight)}</td><td class="num">${fmt(e.cost)}</td><td class="num ${cls(e.ret)}">${e.kind === "매도" ? pct(e.ret) : "-"}</td><td class="lines">${esc(e.reason || e.order || "")}</td></tr>`).join("")
    : '<tr><td colspan="8" class="lines">이날 매수·매도 없음</td></tr>';
  $("#bookHold tbody").innerHTML = b.hold.length ? b.hold.map((h) => `<tr><td><b>${esc(h.name)}</b></td><td>${esc(h.tech)}</td><td>${ymd(h.buy_day)}</td><td class="num">${fmt(h.entry)}</td>
    <td class="num">${w1(h.weight)}</td><td class="num">${fmt(h.close)}</td><td class="num ${cls(h.unreal)}">${pct(h.unreal)}</td><td class="num">${h.held_days}/${h.max_days}일</td>
    <td class="num">${fmt(h.stop)}</td><td class="num">${fmt(h.target1)}</td><td class="num">${fmt(h.target2)}</td></tr>`).join("")
    : '<tr><td colspan="11" class="lines">보유 종목 없음</td></tr>';
  const L = b.log || [];
  $("#bMonth").innerHTML = '<option value="">전체</option>' + [...new Set(L.map((t) => t.buy.slice(0, 6)))].sort().reverse().map((m) => `<option value="${m}">${m.slice(0, 4)}-${m.slice(4)}</option>`).join("");
  $("#bTech").innerHTML = '<option value="">전체</option>' + [...new Set(L.map((t) => t.tech))].sort().map((t) => `<option>${esc(t)}</option>`).join("");
  renderBookLog();
}
const manw = (v) => (v == null || isNaN(v) ? "-" : (v >= 0 ? "+" : "") + fmt(v / 1e4) + "만");
let BROWS = [];
function renderBookLog() {
  const L = (BOOK && BOOK.log) || [];
  const sr = $("#bSrc").value, m = $("#bMonth").value, te = $("#bTech").value, r = $("#bRes").value, th = $("#bTh").value, q = $("#bSearch").value.trim();
  BROWS = L.filter((t) => (!sr || t.src === sr) && (!m || t.buy.startsWith(m)) && (!te || t.tech === te) && (!r || (r === "w" ? t.pnl > 0 : t.pnl <= 0)) && (!th || t.th === th) && (!q || (t.name + t.code).includes(q)));
  const pnl = BROWS.reduce((a, t) => a + t.pnl, 0), inv = BROWS.reduce((a, t) => a + t.cost, 0), win = BROWS.filter((t) => t.pnl > 0).length;
  const avg = BROWS.length ? BROWS.reduce((a, t) => a + t.ret, 0) / BROWS.length : null, worst = BROWS.length ? Math.min(...BROWS.map((t) => t.ret)) : null;
  $("#bInfo").textContent = `${BROWS.length}건 표시`;
  $("#bLogMetrics").innerHTML = [["건수", `${BROWS.length}건`, ""], ["승률", BROWS.length ? `${(win / BROWS.length * 100).toFixed(0)}%` : "-", ""], ["손익", manw(pnl), cls(pnl)],
    ["건당 평균", pct(avg), cls(avg)], ["투입금 대비", inv ? pct(pnl / inv) : "-", cls(pnl)], ["한 건 최악", pct(worst), cls(worst)]]
    .map(([k, v, c]) => `<div class="metric"><div class="t">${k}</div><div class="v ${c}">${v}</div></div>`).join("");
  let last = "";
  $("#bookLog tbody").innerHTML = BROWS.map((t, i) => {
    const mm = t.buy.slice(0, 6), head = !m && mm !== last ? `<tr class="ghead"><td colspan="13">${mm.slice(0, 4)}년 ${+mm.slice(4)}월</td></tr>` : ""; last = mm;
    return head + `<tr class="row" data-i="${i}"><td>${ymd(t.buy)}</td><td><b>${esc(t.name)}</b></td><td><b>${esc(t.tech)}</b></td>
      <td>${t.grade ? `<span class="pill ${t.grade === "핵심" ? "core" : ""}">${esc(t.grade)}</span>` : ""} <span class="lines">${esc(t.tier)}</span>${t.leader ? ' <span class="pill k500">대장</span>' : ""}</td>
      <td>${t.kind ? `<span class="pill ${t.kind === "500억" ? "k500" : "k150"}">${esc(t.kind)}</span>` : ""}</td><td class="lines">${esc(t.th)}</td>
      <td class="num">${w1(t.weight)}</td><td class="num">${fmt(t.entry)}</td><td>${t.sell ? ymd(t.sell) : ""} ${fmt(t.exit_px)}</td>
      <td class="lines">${esc(t.reason)}${t.src === "모의 계좌" ? ' <span class="pill core">모의 계좌</span>' : ""}</td>
      <td class="num">${fmt(t.cost / 1e4)}만</td><td class="num ${cls(t.ret)}"><b>${pct(t.ret)}</b></td><td class="num ${cls(t.pnl)}">${manw(t.pnl)}</td></tr>`;
  }).join("") || '<tr><td colspan="13" class="lines">해당 거래 없음</td></tr>';
  $$("#bookLog tr.row").forEach((r) => r.addEventListener("click", () => { $$("#bookLog tr.sel").forEach((x) => x.classList.remove("sel")); r.classList.add("sel"); showBookTrade(BROWS[+r.dataset.i]); }));
}
["#bSrc", "#bMonth", "#bTech", "#bRes", "#bTh"].forEach((s) => $(s).addEventListener("change", renderBookLog));
$("#bSearch").addEventListener("input", renderBookLog);
const isoD = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
async function showBookTrade(t) {
  $("#bSide").innerHTML = `<h3>${esc(t.name)} <span class="lines">${t.code}</span></h3>
    <div class="sub">${esc(t.src)} · ${esc(t.tech)}${t.grade ? " · " + esc(t.grade) : ""}${t.tier ? " · 20일 최고 " + esc(t.tier) : ""}${t.kind ? " · " + esc(t.kind) + " 셋업" : ""} · 테마 ${esc(t.th || "-")}${t.zone ? " · 전날 " + esc(t.zone) : ""}</div>
    <div id="bChart" class="chart"></div>
    <div class="order"><span class="k">매수</span><span>${ymd(t.buy)} · 비중 ${w1(t.weight)}${t.order ? " · " + esc(t.order) : ""}</span><b>${fmt(t.entry)}</b>
    <span class="k">매도</span><span>${t.sell ? ymd(t.sell) + " · " : ""}${esc(t.reason)}</span><b>${fmt(t.exit_px)}</b>
    <span class="k">결과</span><span>투입 ${fmt(t.cost)}원</span><b class="${cls(t.pnl)}">${pct(t.ret)} · ${manw(t.pnl)}</b></div>
    <div style="margin-top:10px"><button class="ghost" id="bToJ">이 종목 매매일지 보기 ↗</button></div>`;
  $("#bToJ").onclick = () => { $("#jStock").value = t.name; $$(".tab")[2].click(); runJournal(); };
  try {
    const ch = await api(`/api/tchart?code=${t.code}`);
    const rows = ch.bars.rows, i0 = rows.findIndex((r) => r[0] >= isoD(t.buy)), i1 = t.sell ? rows.findIndex((r) => r[0] >= isoD(t.sell)) : -1;
    const bars = { ...ch.bars, rows: rows.slice(Math.max(0, i0 - 60), Math.min(rows.length, (i1 < 0 ? rows.length : i1) + 15)) };
    const marks = [{ date: isoD(t.buy), type: "buy", price: t.entry, label: t.tech }];
    if (t.sell) marks.push({ date: isoD(t.sell), type: "sell", price: t.exit_px });
    const hl = [{ y: t.entry, label: "매수", color: "#ff5d64" }];
    if (t.exit_px) hl.push({ y: t.exit_px, label: "매도", color: "#4f9bff", dash: true });
    drawChart($("#bChart"), bars, { lines: ["ma3", "ma15", "ma20", "env_u", "env_l", "ich120"], marks, hlines: hl, mdDays: new Set(ch.md_days) });
  } catch (e) { $("#bChart").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
$$(".tab")[1].addEventListener("click", loadBook);

loadWatch();
