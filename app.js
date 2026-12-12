// Still Unnamed: draws site/data/site.json, searches site/data/genes.json.
const ROOTS = [
  { key: "orf", label: "C#orf# (open reading frame)", color: "var(--s1)" },
  { key: "FAM", label: "FAM# (family with sequence similarity)", color: "var(--s2)" },
  { key: "KIAA", label: "KIAA# (clone number)", color: "var(--s3)" },
];
const fmt = n => n.toLocaleString("en-US");
const yearOf = d => +d.slice(0, 4) + (d.endsWith("12-31") ? 1 : (+d.slice(5, 7) - 1) / 12);

// Stacked layers: for each root, [x, y0, y1] per point, bottom to top.
function stack(series) {
  return ROOTS.map((r, i) => series.map(p => {
    const y0 = ROOTS.slice(0, i).reduce((s, q) => s + p[q.key], 0);
    return [yearOf(p.date), y0, y0 + p[r.key]];
  }));
}

// Where the chart starts: the last point before the total first reaches 1% of its peak, so the
// years when placeholders were a handful (never more than 7 before 1998) don't take a third of a
// phone's chart width. The table still lists every year.
function chartStart(series) {
  const peak = Math.max(...series.map(p => p.total));
  const first = series.findIndex(p => p.total >= peak / 100);
  return Math.max(0, first - 1);
}

// "(25 of them in 2019)": the busiest rename year among the dated Excel renames, from the data.
function peakYear(renamed) {
  const n = {};
  for (const g of renamed) if (g.c) n[g.c.slice(0, 4)] = (n[g.c.slice(0, 4)] || 0) + 1;
  const [y, k] = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || [];
  return !y ? "" : k === renamed.length ? ` (all in ${y})` : ` (${k} of them in ${y})`;
}

// The symbol a user typed, matched against a current or previous symbol.
function lookup(genes, q) {
  q = q.trim().toUpperCase();
  if (!q) return null;
  return genes.find(g => g.s.toUpperCase() === q)
    || genes.find(g => g.p.some(p => p.toUpperCase() === q))
    || null;
}

// Natural order, so C1orf2 sorts before C1orf10.
const natural = (a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

// Genes other than `skip` with a current or previous symbol starting with q, as
// [gene, the symbol that matched], in natural order of that symbol. Typing "FAM72"
// is a partial symbol, not a miss: it finds FAM72A-D, since renamed RUMY1-4.
function prefixed(genes, q, skip) {
  q = q.trim().toUpperCase();
  if (!q) return [];
  const out = [];
  for (const g of genes) {
    if (g === skip) continue;
    const hit = [g.s, ...g.p].find(s => s.toUpperCase().startsWith(q));
    if (hit) out.push([g, hit]);
  }
  return out.sort((a, b) => natural(a[1], b[1]));
}

// The chromosome a cytogenetic location names ("11q14.1" -> "11", "Xp22.33" -> "X"),
// or null for "mitochondria", "not on reference assembly" and the like.
const chromOf = loc => (/^(\d{1,2}|X|Y)(?=[pq]|$|\s|cen)/.exec(loc || "") || [])[1] || null;
const CHROMS = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), "X", "Y"];

// Still-placeholder genes per chromosome, 1-22, X, Y in order (zeros kept: Y has none,
// and saying so is the answer), each split by root and sorted naturally; then any
// still-unnamed gene with no chromosome, so the rows always add up to the hero number.
// g.r is the root build.py gave the current symbol, so the split never re-derives it.
function byChrom(genes) {
  const rows = new Map(CHROMS.map(c => [c, { chr: c, genes: [] }]));
  for (const g of genes) {
    if (!g.still) continue;
    const c = chromOf(g.loc) || "other";
    if (!rows.has(c)) rows.set(c, { chr: c, genes: [] });
    rows.get(c).genes.push(g);
  }
  return [...rows.values()].filter(r => r.chr !== "other" || r.genes.length).map(r => {
    r.genes.sort((a, b) => natural(a.s, b.s));
    for (const k of ROOTS.map(q => q.key)) r[k] = r.genes.filter(g => g.r === k).length;
    return r;
  });
}

// The symbol a page URL asks for: "#C12orf54" -> "C12orf54", "" for no hash. A hand-typed
// or truncated escape ("#C1%2") is taken as written rather than thrown.
function symFromHash(hash) {
  const h = String(hash || "").replace(/^#/, "");
  try { return decodeURIComponent(h).trim(); } catch { return h.trim(); }
}

// One gene's story as lines of text, oldest first.
function story(g) {
  const out = [`approved ${g.a || "on an unknown date"}${g.p.length ? ` as ${g.p.join(", then ")}` : ` as ${g.s}`}`];
  if (g.p.length) out.push(`renamed ${g.s} on ${g.c || "an undated day"}`);
  if (g.still) out.push("still a placeholder today");
  return out;
}

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function draw(site) {
  // drawn at the container's own pixel width, so text stays 11px on a phone
  const box = document.getElementById("chart");
  const W = Math.max(300, Math.round(box.clientWidth)), narrow = W < 560;
  const H = narrow ? 240 : 320, m = { l: 40, r: narrow ? 92 : 120, t: 10, b: 26 };
  const i0 = chartStart(site.series), series = site.series.slice(i0), layers = stack(series);
  const x0 = yearOf(series[0].date), x1 = yearOf(series[series.length - 1].date);
  const ymax = Math.ceil(Math.max(...series.map(p => p.total), ...site.anchors.map(a => a.count)) / 200) * 200;
  const X = x => m.l + (x - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = y => H - m.b - y / ymax * (H - m.t - m.b);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": `Stacked area chart of placeholder gene symbols, ${x0} to today` });
  box.prepend(svg);
  for (let y = 0; y <= ymax; y += 200) {
    svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(y), y2: Y(y), stroke: "var(--grid)" }, svg);
    svgEl("text", { x: m.l - 6, y: Y(y) + 4, "text-anchor": "end" }, svg).textContent = fmt(y);
  }
  const step = narrow ? 10 : 5;
  for (let yr = Math.ceil(x0 / step) * step; yr <= x1; yr += step) {
    svgEl("text", { x: X(yr), y: H - 8, "text-anchor": "middle" }, svg).textContent = yr;
  }
  layers.forEach((pts, i) => {
    const top = pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[2]).toFixed(1)}`);
    const bot = pts.slice().reverse().map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`);
    svgEl("polygon", { points: top.concat(bot).join(" "), fill: ROOTS[i].color,
      stroke: "var(--card)", "stroke-width": 2, "stroke-linejoin": "round" }, svg);
  });
  // direct labels at the right edge, centred on each layer's last band, then pushed apart:
  // a thin top band (KIAA# at phone height) otherwise lands on its neighbour's label
  const labs = layers.map((pts, i) => { const last = pts[pts.length - 1];
    return { i, y: Y((last[1] + last[2]) / 2) + 4, n: last[2] - last[1] }; });
  labs.sort((a, b) => b.y - a.y).forEach((l, k, all) => { if (k) l.y = Math.min(l.y, all[k - 1].y - 14); });
  for (const l of labs) {
    svgEl("text", { x: W - m.r + 8, y: l.y, class: "lab" }, svg)
      .textContent = `${ROOTS[l.i].key === "orf" ? "C#orf#" : ROOTS[l.i].key + "#"} ${fmt(l.n)}`;
  }
  for (const a of site.anchors) {
    svgEl("circle", { cx: X(yearOf(a.date)), cy: Y(a.count), r: 5, fill: "var(--card)",
      stroke: "var(--ink)", "stroke-width": 2 }, svg);
  }
  const cross = svgEl("line", { y1: m.t, y2: H - m.b, stroke: "var(--ink-3)", "stroke-width": 1, visibility: "hidden" }, svg);
  const tip = document.getElementById("tip");
  const hit = svgEl("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  const show = ev => {
    const r = svg.getBoundingClientRect();
    const sx = (ev.clientX - r.left) / r.width * W;
    let best = 0;
    series.forEach((p, i) => { if (Math.abs(X(yearOf(p.date)) - sx) < Math.abs(X(yearOf(series[best].date)) - sx)) best = i; });
    const p = series[best], px = X(yearOf(p.date));
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    tip.innerHTML = `<b>${p.date.endsWith("12-31") ? "end of " + p.date.slice(0, 4) : p.date}</b><br>`
      + ROOTS.map(q => `${q.key === "orf" ? "C#orf#" : q.key + "#"}: <b>${fmt(p[q.key])}</b>`).join("<br>")
      + `<br>total <b>${fmt(p.total)}</b> of ${fmt(p.approved)} approved`;
    tip.style.display = "block";
    const left = px / W * r.width;
    const want = left > r.width / 2 ? left - tip.offsetWidth - 10 : left + 10;
    tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, want)) + "px";
    tip.style.top = "10px";
  };
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", () => { tip.style.display = "none"; cross.setAttribute("visibility", "hidden"); });

  document.getElementById("legend").innerHTML = ROOTS.map(r => `<span><i style="background:${r.color}"></i>${r.label}</span>`).join("")
    + `<span><i class="anc"></i>HGNC's own published count</span>`;
  const before = site.series.slice(0, i0 + 1);
  document.getElementById("anchor-note").innerHTML = (i0 ? `Starts ${x0}: before then there were never more than `
    + `${fmt(Math.max(...before.map(p => p.total)))} placeholders; the table has every year. ` : "")
    + "Checked against HGNC's own counts: "
    + site.anchors.map(a => `${a.date.slice(0, 7)}: rebuilt ${fmt(a.rebuilt)}, HGNC <a href="${a.src}">${a.approx ? "about " : ""}${fmt(a.count)}</a>`).join("; ") + ".";
  document.getElementById("table").innerHTML = "<table><thead><tr><th>As of</th>"
    + ROOTS.map(r => `<th>${r.key === "orf" ? "C#orf#" : r.key + "#"}</th>`).join("") + "<th>Total</th><th>Approved genes</th></tr></thead><tbody>"
    + site.series.map(p => `<tr><td>${p.date}</td>${ROOTS.map(r => `<td>${fmt(p[r.key])}</td>`).join("")}<td>${fmt(p.total)}</td><td>${fmt(p.approved)}</td></tr>`).join("")
    + "</tbody></table>";
}

// "35 named so far in 2026, of the 420 on 1 January; no new placeholder given."
function yearLine(yr) {
  const n = yr.named.length, k = yr.new.length;
  return `${n ? fmt(n) : "None"} named so far in ${yr.y}, of the ${fmt(yr.start)} on 1 January; `
    + (k ? `${fmt(k)} new placeholder${k > 1 ? "s" : ""} given (${yr.new.join(", ")}).` : "no new placeholder given.");
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

const HITS = 12;
// `where`: in a list that is all placeholders on one chromosome, say the band instead, and
// how much has been written about each, so a reader can pick one to read up on from the list
function hitsHTML(hits, cap, where) {
  return `<ul class="hits">${hits.slice(0, cap).map(([g]) => `<li><button type="button" data-s="${esc(g.s)}">`
    + `<code>${esc([...g.p, g.s].join(" → "))}</code>`
    + (where ? ` <span class="muted">${esc(g.loc)}${PAPERS && typeof g.pm === "number" ? ` · ${papersShort(g.pm)}` : ""}</span>`
      : g.still ? ` <span class="muted">still a placeholder${PAPERS && typeof g.pm === "number" ? ` · ${papersShort(g.pm)}` : ""}</span>` : "")
    + `</button></li>`).join("")}</ul>`
    + (hits.length > cap ? `<p class="muted"><button type="button" class="all" data-all>Show all ${fmt(hits.length)}</button> or keep typing.</p>` : "");
}

// How the hits spell what was typed ("fam" -> "FAM", "c12orf" -> "C12orf"): every hit's
// matched symbol starts with it, case aside, so the first one's opening letters are it
function typedAs(hits, t) {
  return hits.length ? hits[0][1].slice(0, t.length) : t.toUpperCase();
}

function chromHTML(rows) {
  const max = Math.max(1, ...rows.map(r => r.genes.length));
  return rows.map(r => `<button type="button" class="chr" data-chr="${esc(r.chr)}" aria-expanded="false"`
    + ` aria-label="Chromosome ${esc(r.chr)}: ${r.genes.length} still unnamed">`
    + `<span class="cn">${r.chr === "other" ? "other" : esc(r.chr)}</span><span class="bar">`
    + ROOTS.map(q => r[q.key] ? `<i style="width:${(r[q.key] / max * 100).toFixed(1)}%;background:${q.color}"></i>` : "").join("")
    + `</span><b>${fmt(r.genes.length)}</b></button>`).join("");
}

// Europe PMC's own search for the query fetch_papers.py counted, so a count can be checked
function epmcURL(query, s) { return "https://europepmc.org/search?query=" + encodeURIComponent(query.split("{s}").join(s)); }
const papersShort = n => n === 0 ? "no papers" : `${fmt(n)} paper${n > 1 ? "s" : ""}`;
// A chromosome's genes in the order asked for: as byChrom sorted them, or most papers first
// (ties keep that order, so equal counts still read C1orf before FAM before KIAA, 2 before 10)
function chromOrder(genes, byPapers) {
  return byPapers ? genes.map((g, i) => [g, i]).sort((a, b) => (b[0].pm || 0) - (a[0].pm || 0) || a[1] - b[1]).map(([g]) => g) : genes;
}
function papersLine(n) { return n === 0 ? "No paper mentions it in a title or abstract" : `Mentioned in the title or abstract of ${fmt(n)} paper${n > 1 ? "s" : ""}`; }

// Does being written about predict a name? site.predict (build.predict_bands): every gene that
// was a placeholder on a cohort date, banded by papers mentioning it BEFORE that date, and how
// many of each band have been named since. Fixed before the outcome, so not conditioned on it.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = d => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const pct = (k, n) => Math.round(100 * k / n) + "%";
const bandLabel = b => b.hi === null ? `${b.lo} or more` : b.lo === b.hi ? (b.lo ? fmt(b.lo) : "none") : `${b.lo}-${b.hi}`;
function predictLine(predict) {
  const R = Object.keys(predict).sort().pop(), bands = predict[R];
  const none = bands[0], top = bands[bands.length - 1], n = bands.reduce((t, b) => t + b.n, 0);
  const lead = top.named / top.n <= none.named / none.n ? "Being written about has not meant being named next."
    : "So far, the genes more written about have been named more often.";
  return `${lead} Of the ${fmt(n)} genes that were placeholders on ${longDate(R)}, ${pct(none.named, none.n)} of the ${fmt(none.n)}`
    + ` that no paper had mentioned have been named since, and ${pct(top.named, top.n)} of the ${fmt(top.n)} that ${bandLabel(top)}`
    + ` papers had (papers before ${R.slice(0, 4)}).`;
}
function predictTable(predict) {
  const Rs = Object.keys(predict).sort();
  return `<table><thead><tr><th>Papers</th>${Rs.map(R => `<th>On ${esc(R)}</th>`).join("")}</tr></thead><tbody>`
    + predict[Rs[0]].map((b, i) => `<tr><td>${esc(bandLabel(b))}</td>`
      + Rs.map(R => { const x = predict[R][i]; return `<td>${fmt(x.named)} of ${fmt(x.n)} (${pct(x.named, x.n)})</td>`; }).join("") + "</tr>").join("")
    + "</tbody></table>";
}

let PAPERS = null;  // site.papers, set by main(): {asof, query, top, none}
function geneHTML(g) {
  const link = `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/${esc(g.id)}`;
  const pm = g.still && typeof g.pm === "number" && PAPERS
    ? `<p class="papers">${papersLine(g.pm)} (<a href="${esc(epmcURL(PAPERS.query, g.s))}">Europe PMC</a>, ${esc(PAPERS.asof)}).</p>` : "";
  return `<div><span class="sym">${esc(g.s)}</span> · ${esc(g.n)} · ${esc(g.loc)} · <a href="${link}">HGNC</a>`
    + ` · <a href="#${esc(encodeURIComponent(g.s))}" class="share">link to this gene</a></div>`
    + `<ul class="hist">${story(g).map(l => `<li>${esc(l)}</li>`).join("")}</ul>` + pm;
}

// A miss says what was searched (only the genes that ever had a placeholder symbol), so a
// typo or a gene that always had a real name is not left at a dead end: HGNC's own search
// finds every approved, previous and alias symbol.
function missHTML(t, n) {
  const T = esc(t.toUpperCase());
  const link = `https://www.genenames.org/tools/search/#!/?query=${esc(encodeURIComponent(t))}`;
  return `<p class="muted">${T} was never a placeholder symbol: it is not one of the ${fmt(n)} protein-coding genes that ever had one.</p>`
    + `<p><a class="hgnc-search" href="${link}">Look up ${T} on HGNC</a></p>`;
}

// A miss on a symbol that LOOKS like a placeholder (others.json) says why it is not counted,
// rather than that it never was one: its gene is not protein-coding (C1orf220, FAM30A, a
// pseudogene once called FAM108A2), or the symbol is built on a placeholder with a suffix
// (KIAA0319L, FAM120AOS), in which case the root it is built on opens from here if it is counted.
const LOOSE = /^(C(\d+|X|Y)orf\d+|FAM\d+[A-Z]?\d*|KIAA\d+)/i;
const BARE = [/^C(\d+|X|Y)orf\d+$/i, /^FAM\d+[A-Z]?\d*$/i, /^KIAA\d+$/i];
const GROUP = { "pseudogene": "a pseudogene", "non-coding RNA": "a non-coding RNA gene" };
function otherHTML(o, t, genes) {
  const T = t.trim().toUpperCase(), hit = [o.s, ...o.p].find(s => s.toUpperCase() === T) || o.s;
  const link = `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/${esc(o.id)}`;
  const head = `<div><span class="sym">${esc(o.s)}</span> · ${esc(o.n)} · <a href="${link}">HGNC</a></div>`
    + (hit !== o.s ? `<ul class="hist"><li>previously ${esc(hit)}</li></ul>` : "");
  if (o.g !== "protein-coding gene")
    return head + `<p class="muted">${esc(hit)} has a placeholder symbol, but on ${esc(GROUP[o.g] || `a locus HGNC groups as “${o.g}”`)}, `
      + `not a protein-coding gene, and only protein-coding genes are counted here.</p>`;
  const base = (hit.match(LOOSE) || [hit])[0], r = lookup(genes, base);
  return head + (BARE.some(b => b.test(hit)) ? "" : `<p class="muted">${esc(hit)} is built on the placeholder ${esc(base)} with a suffix `
      + `(“${esc(hit.slice(base.length))}”), so it is not counted: only bare C#orf#, FAM# and KIAA# symbols are.</p>`)
    + (r ? `<p class="muted">${esc(base)} itself is:</p>` + hitsHTML([[r, base]], 1) : "");
}

// A miss on one of the Excel panel's genes (SEPT1, MARCHF1, FEB3) is not a dead end: the
// page lists them, so the lookup says what happened to the one typed, by old or new symbol.
function excelHit(ex, q) {
  q = q.trim().toUpperCase();
  if (!q || !ex) return null;
  const is = g => g.s.toUpperCase() === q || g.p.some(p => p.toUpperCase() === q);
  const r = ex.renamed.find(is), m = (ex.merged || []).find(is);
  return r ? { g: r, merged: false } : m ? { g: m, merged: true } : null;
}
function excelHTML(x, t, n) {
  const g = x.g, T = t.trim().toUpperCase(), hit = [g.s, ...g.p].find(s => s.toUpperCase() === T) || g.s;
  const link = g.id ? ` · <a href="https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/${esc(g.id)}">HGNC</a>` : "";
  const head = `<div><span class="sym">${esc(g.s)}</span> · ${esc(g.n)}${link}</div>`;
  const not = `None of its symbols was ever a placeholder, so it is not counted here.`;
  return head + (x.merged
    ? `<p class="muted">${esc(g.p.join(", "))} looks like a date, but it was an older locus symbol that turned out to be ${esc(g.s)}, `
      + `and ${esc(g.s)} itself was never renamed. ${not}</p>`
    : `<ul class="hist"><li>renamed ${esc(g.s)} from ${esc(g.p.join(", "))} on ${esc(g.c)}</li></ul>`
      + `<p class="muted">${esc(g.s)} is one of the ${fmt(n)} genes HGNC renamed because spreadsheets read its old symbol `
      + `${esc(g.p.includes(hit) ? hit : g.p[g.p.length - 1])} as a date (see “The genes Excel turned into dates” below). ${not}</p>`);
}

async function main() {
  const site = await (await fetch("data/site.json")).json();
  document.getElementById("still").textContent = fmt(site.still);
  document.getElementById("still-s").textContent = `of ${fmt(site.protein_coding)} human protein-coding genes are still known only by a placeholder. `
    + `${fmt(site.ever - site.still)} more were placeholders once and have since been named.`
    + (site.year ? " " + yearLine(site.year) : "");
  document.getElementById("asof").textContent = site.asof;
  draw(site);
  // this year's renames, all of them (newest 12 shown, the rest one tap away); before the
  // year's first rename, the 12 most recent ever
  const yr = site.year, mine = yr && yr.named.length ? yr.named : null, named = mine || site.recent;
  const li = g => `<li><code>${esc(g.p.join(" → "))}</code> → <a href="#${esc(encodeURIComponent(g.s))}"><code><b>${esc(g.s)}</b></code></a>, ${esc(g.n)} <span class="muted">${esc(g.c)}</span></li>`;
  if (mine) {
    document.getElementById("recent-h").textContent = `Named in ${yr.y}`;
    document.getElementById("recent-s").textContent = `Every gene that was a placeholder on 1 January ${yr.y} and has a real name now, newest first.`;
  }
  document.getElementById("recent").innerHTML = named.slice(0, HITS).map(li).join("");
  if (named.length > HITS) {
    const more = document.getElementById("recent-more");
    more.hidden = false;
    more.querySelector("summary").textContent = `Show the other ${fmt(named.length - HITS)}`;
    document.getElementById("recent-rest").innerHTML = named.slice(HITS).map(li).join("");
  }
  const ex = site.excel;
  document.getElementById("excel-s").textContent = `Spreadsheets read SEPT1 as 1 September, so HGNC renamed ${ex.renamed.length} human genes `
    + `whose symbols looked like dates${peakYear(ex.renamed)}. `
    // a date-like old symbol on a gene that was never renamed (FEB3 on SCN1A) is a merged locus, not an Excel rename
    + ((ex.merged || []).length ? `Not counted: ${ex.merged.map(g => `${g.p.join(", ")}, an older locus symbol that turned out to be ${g.s}`).join("; ")}`
      + ` (${ex.merged.length > 1 ? "those genes were" : `${ex.merged[0].s} itself was`} never renamed). ` : "")
    + `${ex.still.length ? `Still at risk: ${ex.still.join(", ")}.` : "No current symbol still looks like a date."}`;
  document.getElementById("excel").innerHTML = ex.renamed.map(g =>
    `<li><code>${esc(g.p.join(", "))}</code> → <a href="#${esc(encodeURIComponent(g.s))}"><code><b>${esc(g.s)}</b></code></a> <span class="muted">${esc(g.c)}</span></li>`).join("");

  let genes = null, others = null;
  const load = async () => genes = genes || await (await fetch("data/genes.json")).json();
  // fetched on the first miss only: 0.1 MB nobody who finds their gene needs
  const loadOthers = async () => others = others || await (await fetch("data/others.json")).json();
  const q = document.getElementById("q"), out = document.getElementById("gene");
  let all = false;  // "Show all N" was tapped for this query; typing resets it
  const run = async () => {
    await load();
    const t = q.value.trim(), g = lookup(genes, t), hits = prefixed(genes, t, g);
    const T = esc(typedAs(hits, t)), cap = all ? Infinity : null;
    const o = t && !g && LOOSE.test(t) ? lookup(await loadOthers(), t) : null;
    const x = t && !g && !o && !hits.length ? excelHit(ex, t) : null;
    if (q.value.trim() !== t) return;  // typed on while others.json loaded: that keystroke's run answers
    out.innerHTML = !t ? "" : g || o ? (g ? geneHTML(g) : otherHTML(o, t, genes))
        + (hits.length ? `<p class="muted">Also starting with ${T}:</p>` + hitsHTML(hits, cap || 6) : "")
      : hits.length ? `<p class="muted">${fmt(hits.length)} gene${hits.length > 1 ? "s" : ""} start${hits.length > 1 ? "" : "s"} with ${T}:</p>` + hitsHTML(hits, cap || HITS)
      : x ? excelHTML(x, t, ex.renamed.length) : missHTML(t, genes.length);
    // the address names the gene on screen, so it can be bookmarked, shared or reloaded;
    // replaceState, so typing a symbol does not stack one Back step per keystroke
    const want = g || x ? "#" + encodeURIComponent((g || x.g).s) : "";
    if (location.hash !== want) history.replaceState(null, "", location.pathname + location.search + want);
  };
  // open the gene a link names (…/still-unnamed/#C12orf54), on arrival and on a hash link
  const fromHash = async () => {
    const s = symFromHash(location.hash);
    if (!s || (lookup(await load(), s) || {}).s === q.value.trim()) return;
    q.value = s;
    await run();
    q.scrollIntoView({ block: "center" });
  };
  window.addEventListener("hashchange", fromHash);
  out.addEventListener("click", e => {
    if (e.target.closest("button[data-all]")) { all = true; run(); return; }
    const b = e.target.closest("button[data-s]");
    if (b) { q.value = b.dataset.s; all = false; run(); }
  });
  // where the still-unnamed genes are: one row per chromosome; tap one to list its genes,
  // tap a gene to open its history in the lookup above
  const rows = byChrom(await load()), chr = document.getElementById("chroms"), list = document.getElementById("chrom-list");
  chr.innerHTML = chromHTML(rows);
  document.getElementById("csv").textContent = `Download all ${fmt(site.still)} as a spreadsheet (CSV): symbol, name, location, date approved, HGNC link`
    + (site.papers ? ", papers" : "");
  // the still-unnamed genes papers mention most: the ones a newcomer to a gene can read up on
  // (not the likeliest to be named next: predictLine says what being written about has meant)
  if (site.papers) {
    PAPERS = site.papers;
    const by = new Map(genes.map(g => [g.s, g]));
    document.getElementById("studied-s").textContent = `Counted by how many papers mention the symbol in their title or abstract`
      + ` (Europe PMC, ${site.papers.asof}). ${fmt(site.papers.none)} of the ${fmt(site.still)} appear in none.`;
    document.getElementById("studied").innerHTML = site.papers.top.map(s => by.get(s)).map(g =>
      `<li><a href="#${esc(encodeURIComponent(g.s))}"><code><b>${esc(g.s)}</b></code></a> <span class="muted">${esc(g.loc)}</span>`
      + ` · <a href="${esc(epmcURL(site.papers.query, g.s))}">${fmt(g.pm)} paper${g.pm > 1 ? "s" : ""}</a></li>`).join("");
  }
  if (site.predict) {
    document.getElementById("predict-s").textContent = predictLine(site.predict);
    document.getElementById("predict").innerHTML = predictTable(site.predict);
    document.getElementById("predict-more").hidden = false;
  }
  chr.addEventListener("click", e => {
    const b = e.target.closest("button[data-chr]");
    if (!b) return;
    const open = b.getAttribute("aria-expanded") !== "true";
    chr.querySelectorAll("button[data-chr]").forEach(x => x.setAttribute("aria-expanded", "false"));
    const r = rows.find(x => x.chr === b.dataset.chr);
    if (!open || !r.genes.length) {
      list.innerHTML = open ? `<p class="muted">No gene on chromosome ${esc(r.chr)} is still a placeholder.</p>` : "";
      return;
    }
    b.setAttribute("aria-expanded", "true");
    shown = r;
    showChrom(false);
    list.scrollIntoView({ block: "nearest" });
  });
  let shown = null;  // the open chromosome's row, re-listed when its order is switched
  const showChrom = byPapers => {
    list.innerHTML = `<p class="muted">Still unnamed on chromosome ${esc(shown.chr)}: ${fmt(shown.genes.length)}</p>`
      + (PAPERS ? `<p class="order">Order: <button type="button" data-order="name" aria-pressed="${!byPapers}">A–Z</button>`
        + ` <button type="button" data-order="papers" aria-pressed="${byPapers}">most papers first</button></p>` : "")
      + hitsHTML(chromOrder(shown.genes, byPapers).map(g => [g, g.s]), Infinity, true);
  };
  list.addEventListener("click", e => {
    const o = e.target.closest("button[data-order]");
    if (o) { showChrom(o.dataset.order === "papers"); return; }
    const b = e.target.closest("button[data-s]");
    if (b) { q.value = b.dataset.s; run(); q.scrollIntoView({ block: "center" }); }
  });
  document.getElementById("f").addEventListener("submit", e => { e.preventDefault(); run(); });
  q.addEventListener("input", () => { all = false; if (q.value.trim().length >= 3) run(); else out.innerHTML = ""; });
  await fromHash();
}

if (typeof module !== "undefined") module.exports = { typedAs, chromOrder, papersShort, predictLine, predictTable, excelHit, excelHTML, epmcURL, papersLine, chartStart, peakYear, yearLine, stack, lookup, prefixed, story, chromOf, byChrom, symFromHash, ROOTS };
else main();
