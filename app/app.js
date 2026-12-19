/* Chalcedon Research Studio: front end. Plain JS, no build step, works from file:// or the local server. */
(() => {
"use strict";
const S = window.STUDIO || {};
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
const fmt = t => { t = Math.max(0, Math.floor(t)); return `${Math.floor(t/3600)}:${String(Math.floor(t%3600/60)).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`; };
const toSec = s => s.split(":").reduce((a, x) => a * 60 + +x, 0);
// Greek-friendly search: strip accents/breathings, lower-case, fold final sigma.
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ᷀-᷿̓̔͂ͅ]/g, "")
  .replace(/[’᾿᾽']/g, "'").toLowerCase().replace(/ς/g, "σ");
const SPK = {C: "Craig", A: "Agen", D: "Daniel", X: "Other (video)", Q: "Question", U: "Unclear"};

/* ---------- persistent state ---------- */
const KEY = "chalcedon-studio-v1";
const blank = () => ({notes: [], bookmarks: [], verdicts: {}, reviewed: {}, answers: {}, revealed: {}, selfmark: {},
  readings: {}, checklist: {}, quotes: [], modDone: {}, drill: {}, theme: null, transcript: "whisper"});
let st;
try { st = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { st = blank(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast("Could not save: " + e.message); } };
const toast = m => { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2600); };

/* ---------- theme ---------- */
const applyTheme = () => {
  const dark = st.theme ? st.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
};
$("#theme").onclick = () => { st.theme = document.documentElement.classList.contains("dark") ? "light" : "dark"; save(); applyTheme(); };
applyTheme();

/* ---------- navigation ---------- */
const views = {};
function show(v) {
  $$("#nav button").forEach(b => b.classList.toggle("on", b.dataset.view === v));
  $$(".view").forEach(x => x.classList.toggle("on", x.id === "v-" + v));
  if (views[v]) views[v]();
  location.hash = v;
}
$$("#nav button").forEach(b => b.onclick = () => show(b.dataset.view));

/* ---------- data ---------- */
const TR = S.transcript || {sections: [], captions: [], whisper: null};
const CLAIMS = (S.claims || []).sort((a, b) => a.t0 - b.t0);
const LIB = S.library || {texts: {}, catalogue: {works: [], secondary: []}};
const MODS = S.modules || {course: [], built: {}};
const SECONDARY = Object.fromEntries((LIB.catalogue.secondary || []).map(x => [x.id, x]));
const vClass = v => /^Accurate$/.test(v) ? "v-good" : /Mostly/.test(v) ? "v-mid" :
  /Disputed|Unverified/.test(v) ? "v-open" : /Partly|Taken out|Anachron/.test(v) ? "v-mid" : "v-bad";
const VERDICTS = ["Accurate","Mostly accurate but needs nuance","Partly true but misleading","Unsupported","Misquoted",
  "Taken out of context","Historically unlikely","False","Anachronistic","Disputed among scholars","Unverified"];

/* ---------- video ---------- */
/* Player: the YouTube video (works anywhere online). When the studio runs from this computer and the downloaded
   file video/debate.mp4 is present, that is used instead (works offline). Both expose the same small interface. */
const YT_ID = (S.transcript && S.transcript.youtube_id) || "Xe7NMob29H8";
const video = $("#video");
let A = null, B = null;
const player = {
  mode: "none", yt: null,
  time() { return this.mode === "local" ? video.currentTime : this.yt && this.yt.getCurrentTime ? this.yt.getCurrentTime() : 0; },
  seek(t) {
    if (this.mode === "local") { video.currentTime = t; video.play().catch(() => {}); }
    else if (this.yt && this.yt.seekTo) { this.pending = t; this.yt.seekTo(t, true); this.yt.playVideo(); }
    setTimeout(tick, 300);
  },
  rate(r) { if (this.mode === "local") video.playbackRate = r; else if (this.yt && this.yt.setPlaybackRate) this.yt.setPlaybackRate(r); },
};
const ytLink = t => `https://www.youtube.com/watch?v=${YT_ID}&t=${Math.floor(t)}s`;
function useYouTube() {
  player.mode = "youtube"; video.hidden = true; video.removeAttribute("src");
  $("#vidsrc").innerHTML = `Video: <a href="https://www.youtube.com/watch?v=${YT_ID}" target="_blank" rel="noopener">Orthodox Christian Theology on YouTube</a>, embedded.`;
  window.onYouTubeIframeAPIReady = () => {
    player.yt = new YT.Player("yt", {videoId: YT_ID, playerVars: {rel: 0, playsinline: 1, modestbranding: 1},
      events: {onReady: () => tick(), onStateChange: e => {
        // An advert can play first and swallow a jump: re-apply it once the debate itself is playing.
        if (e.data === 1 && player.pending != null) {
          if (Math.abs(player.yt.getCurrentTime() - player.pending) > 3) player.yt.seekTo(player.pending, true);
          else player.pending = null;
        }
        tick();
      }}});
  };
  const sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api";
  sc.onerror = () => $("#vidsrc").textContent = "The YouTube player could not load (are you offline?).";
  document.head.appendChild(sc);
}
const isLocal = location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname);
if (isLocal && !/[?&]yt\b/.test(location.search)) {
  player.mode = "local"; $("#yt").hidden = true; video.hidden = false; video.src = "video/debate.mp4";
  $("#vidsrc").textContent = "Video: the downloaded copy on this computer.";
  video.addEventListener("error", () => { $("#yt").hidden = false; useYouTube(); }, {once: true});
} else useYouTube();
setInterval(() => { if (player.mode !== "none") tick(); }, 400);
$("#rate").onchange = e => player.rate(+e.target.value);
const seek = t => player.seek(t);
$("#setA").onclick = () => { A = player.time(); abInfo(); };
$("#setB").onclick = () => { B = player.time(); abInfo(); };
$("#clearAB").onclick = () => { A = B = null; abInfo(); };
const abInfo = () => $("#abinfo").textContent = A != null ? `Loop ${fmt(A)} → ${B != null ? fmt(B) : "…"}` : "";
$("#bookmark").onclick = () => {
  const label = prompt("Bookmark label:", "Bookmark at " + fmt(player.time())); if (label == null) return;
  st.bookmarks.push({t: player.time(), label}); save(); renderBookmarks();
};
$("#noteHere").onclick = () => { newNote({t: player.time()}); show("notebook"); };
function renderBookmarks() {
  $("#bmlist").innerHTML = st.bookmarks.sort((a, b) => a.t - b.t).map((b, i) =>
    `<span class="bm"><a href="#" data-t="${b.t}">${fmt(b.t)} ${esc(b.label)}</a> <a href="#" data-del="${i}" title="Remove">×</a></span>`).join("");
  $$("#bmlist a[data-t]").forEach(a => a.onclick = e => { e.preventDefault(); seek(+a.dataset.t); });
  $$("#bmlist a[data-del]").forEach(a => a.onclick = e => { e.preventDefault(); st.bookmarks.splice(+a.dataset.del, 1); save(); renderBookmarks(); });
}
$("#chapters").innerHTML = TR.sections.map(s => `<button data-t="${s.t}"><span class="ts">${fmt(s.t)}</span>${esc(s.title)}</button>`).join("");
$$("#chapters button").forEach(b => b.onclick = () => seek(+b.dataset.t));

/* ---------- transcript ---------- */
let segs = [], segEls = [];
const tsel = $("#tsource");
if (!TR.whisper) { tsel.value = "captions"; tsel.options[0].disabled = true; tsel.options[0].text += " (not built yet)"; }
else tsel.value = st.transcript === "captions" ? "captions" : "whisper";
tsel.onchange = () => { st.transcript = tsel.value; save(); renderTranscript(); };
function renderTranscript() {
  segs = (tsel.value === "whisper" && TR.whisper) ? TR.whisper : TR.captions;
  const q = norm($("#tsearch").value.trim());
  let html = "", sec = -1, n = 0;
  segs.forEach((s, i) => {
    const si = TR.sections.filter(x => x.t <= s.t + 0.5).length - 1;
    if (si !== sec && !q) { sec = si; if (TR.sections[si]) html += `<div class="seg-sec">${esc(TR.sections[si].title)}</div>`; }
    if (q && !norm(s.text).includes(q)) return;
    n++;
    let text = esc(s.text);
    if (q) { const re = new RegExp("(" + $("#tsearch").value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"); text = text.replace(re, "<mark>$1</mark>"); }
    const who = s.spk ? `<span class="who ${s.spk} ${s.conf === "low" ? "low" : ""}" title="speaker confidence: ${esc(s.conf || "")}">${SPK[s.spk] || s.spk}</span>` : "";
    html += `<div class="seg" data-i="${i}" data-t="${s.t}"><span class="ts">${fmt(s.t)}</span>${who}${text}</div>`;
  });
  $("#transcript").innerHTML = html || `<p class="muted">No matches.</p>`;
  $("#tcount").textContent = q ? `${n} matching passages` : (segs === TR.captions ? "YouTube auto-captions (lightly cleaned). Speaker labels come from the Whisper pass." : "Whisper transcript from the audio. '?' marks an uncertain speaker.");
  segEls = $$("#transcript .seg");
  segEls.forEach(el => el.onclick = () => seek(+el.dataset.t));
  lastNow = -1;
}
$("#tsearch").oninput = renderTranscript;
let lastNow = -1, lastClaimsKey = "";
function tick() {
  const t = player.time();
  if (player.pending != null && Math.abs(t - player.pending) < 3) player.pending = null;
  if (A != null && B != null && t >= B) player.seek(A);
  // current transcript passage
  let idx = -1;
  for (let i = 0; i < segEls.length; i++) { if (+segEls[i].dataset.t <= t + 0.2) idx = i; else break; }
  if (idx !== lastNow) {
    segEls.forEach(e => e.classList.remove("now"));
    if (idx >= 0) { segEls[idx].classList.add("now"); if ($("#follow").checked && !$("#tsearch").value) { const box = $("#transcript"), el = segEls[idx]; box.scrollTo({top: el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2, behavior: "smooth"}); } }
    lastNow = idx;
  }
  $$("#chapters button").forEach((b, i) => b.classList.toggle("on", +b.dataset.t <= t && (i + 1 >= TR.sections.length || TR.sections[i + 1].t > t)));
  // research panel: claims whose span contains now (with a little lead-in), else the nearest upcoming
  const active = CLAIMS.filter(c => t >= c.t0 - 5 && t <= c.t1 + 20);
  const key = active.map(c => c.id).join(",");
  if (key !== lastClaimsKey) {
    lastClaimsKey = key;
    if (active.length) { $("#research").innerHTML = active.map(c => claimCard(c, true)).join(""); wireCards($("#research")); $("#rpinfo").textContent = `${active.length} claim(s) at ${fmt(t)}`; }
    else {
      const next = CLAIMS.find(c => c.t0 > t);
      $("#rpinfo").textContent = "";
      $("#research").innerHTML = `<p class="muted">No researched claim at ${fmt(t)}.</p>` + (next ? `<p>Next researched claim: <a href="#" data-t="${next.t0}">${fmt(next.t0)} · ${esc(next.speaker)} · ${esc(next.summary.slice(0, 90))}…</a></p>` : "") +
        `<p class="muted small-text">So far only the Letters to Succensus module is researched. The other modules are listed under Study.</p>`;
      $$("#research a[data-t]").forEach(a => a.onclick = e => { e.preventDefault(); seek(+a.dataset.t); });
    }
  }
}
video.addEventListener("seeked", tick);

/* ---------- claim cards ---------- */
function excerptHtml(s) {
  const txt = LIB.texts[s.source_id];
  const name = txt ? `${txt.author}, ${txt.work}` : s.source_id;
  const o = s.excerpt_original ? `<div><div class="lab">Original: ${esc(txt?.original?.heading || (txt?.language || "") + ", PG")}</div><div class="greek">${esc(s.excerpt_original)}</div></div>` : "";
  const e = s.excerpt_translation ? `<div><div class="lab">English: ${esc(((txt?.translations || []).find(x => x.paras.some(p => p.includes(s.excerpt_translation))) || {}).label || "translation")}</div>${esc(s.excerpt_translation)}</div>` : "";
  return `<div class="excerpt ${o && e ? "" : "single"}">${o}${e}</div>
    <div class="small-text muted">${esc(name)} · ${esc(txt?.section_label || "McGuckin §")}${esc(s.section || "?")} · <a href="#" data-open="${esc(s.source_id)}" data-sec="${esc(s.section || "")}" data-find="${esc((s.excerpt_translation || s.excerpt_original || "").slice(0, 240))}">read it in context here</a>${txt?.source_url ? ` · <a href="${esc(txt.source_url)}" target="_blank" rel="noopener">online source ↗</a>` : ""}</div>`;
}
function claimCard(c, compact) {
  const mine = st.verdicts[c.id] || "";
  const refs = (c.academic_refs || []).map(r => SECONDARY[r] ? `<li>${esc(SECONDARY[r].ref)}</li>` : `<li>${esc(r)}</li>`).join("");
  return `<article class="claim ${compact ? "active" : ""}" data-id="${c.id}">
   <h4><span class="id">${c.id}</span> <a href="#" data-t="${c.t0}">${c.start}</a> <span>${esc(c.speaker)}</span> <span class="verdict ${vClass(c.verdict)}">${esc(c.verdict)}</span> <span class="muted small-text">confidence: ${esc(c.confidence)}</span></h4>
   <div>${esc(c.summary)}</div>
   <blockquote>“${esc(c.quote.text)}” <span class="small-text muted">(${c.quote.source === "whisper" ? "Whisper transcript" : "YouTube captions"}, ${c.start}${c.end ? "–" + c.end : ""}; speaker: ${esc(c.speaker_basis || "")})</span></blockquote>
   ${(c.sources || []).map(excerptHtml).join("")}
   <details ${compact ? "" : "open"}><summary>Assessment and context</summary>
     <div class="row"><span class="k">Independent assessment.</span> ${esc(c.assessment)}</div>
     <div class="row"><span class="k">Explicit in the source:</span> ${esc(c.distinction?.explicit)}</div>
     ${c.distinction?.inference ? `<div class="row"><span class="k">Reasonable inference:</span> ${esc(c.distinction.inference)}</div>` : ""}
     ${c.distinction?.later_interpretation ? `<div class="row"><span class="k">Later interpretation:</span> ${esc(c.distinction.later_interpretation)}</div>` : ""}
     <div class="row"><span class="k">Literary context.</span> ${esc(c.literary_context)}</div>
     ${c.historical_context ? `<div class="row"><span class="k">Historical context.</span> ${esc(c.historical_context)}</div>` : ""}
     ${c.opponent_response?.text ? `<div class="row"><span class="k">Opponent's response.</span> ${esc(c.opponent_response.text)} ${(c.opponent_response.claims || []).map(id => `<a href="#" data-claim="${id}">${id}</a>`).join(" ")}</div>` : ""}
     <div class="row"><span class="k">Strongest counter-argument.</span> ${esc(c.strongest_counter)}</div>
     <div class="row small-text muted">Category: ${esc(c.category)} · ${esc(c.author)}, ${esc(c.work)}, ${esc(c.ref)} · ${esc(c.date)} · ${esc(c.language)} · Status: ${esc(c.status)}</div>
     ${refs ? `<div class="row small-text"><span class="k">Academic references:</span><ul>${refs}</ul></div>` : ""}
     ${(c.urls || []).length ? `<div class="row small-text">${c.urls.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, "").slice(0, 60))}</a>`).join(" · ")}</div>` : ""}
   </details>
   <div class="mine"><span class="small-text">My verdict:</span>
     <select data-myverdict="${c.id}"><option value="">—</option>${VERDICTS.map(v => `<option ${v === mine ? "selected" : ""}>${v}</option>`).join("")}</select>
     <label class="small-text"><input type="checkbox" data-reviewed="${c.id}" ${st.reviewed[c.id] ? "checked" : ""}> I've checked this against the source</label>
     <button class="small ghost" data-note="${c.id}">✎ Note</button>
   </div>
  </article>`;
}
function wireCards(root) {
  $$("a[data-t]", root).forEach(a => a.onclick = e => { e.preventDefault(); show("debate"); seek(+a.dataset.t); });
  $$("a[data-open]", root).forEach(a => a.onclick = e => { e.preventDefault(); openText(a.dataset.open, a.dataset.sec, a.dataset.find); });
  $$("a[data-claim]", root).forEach(a => a.onclick = e => { e.preventDefault(); show("claims"); $("#csearch").value = a.dataset.claim; renderClaims(); });
  $$("select[data-myverdict]", root).forEach(s => s.onchange = () => { st.verdicts[s.dataset.myverdict] = s.value; save(); toast("Your verdict is saved"); });
  $$("input[data-reviewed]", root).forEach(c => c.onchange = () => { st.reviewed[c.dataset.reviewed] = c.checked; save(); });
  $$("button[data-note]", root).forEach(b => b.onclick = () => { const c = CLAIMS.find(x => x.id === b.dataset.note); newNote({t: c.t0, claim: c.id, tags: [c.module]}); show("notebook"); });
}

/* ---------- claims view ---------- */
$("#cverdict").innerHTML += VERDICTS.map(v => `<option>${v}</option>`).join("");
$("#cmodule").innerHTML += [...new Set(CLAIMS.map(c => c.module))].map(m => `<option>${m}</option>`).join("");
function renderClaims() {
  const q = norm($("#csearch").value), sp = $("#cspeaker").value, vd = $("#cverdict").value, md = $("#cmodule").value;
  const list = CLAIMS.filter(c => (!sp || c.speaker === sp) && (!vd || c.verdict === vd) && (!md || c.module === md) &&
    (!q || norm(JSON.stringify(c)).includes(q)));
  $("#claimlist").innerHTML = list.map(c => claimCard(c, false)).join("") || `<p class="muted">No claims match.</p>`;
  wireCards($("#claimlist"));
}
["#csearch", "#cspeaker", "#cverdict", "#cmodule"].forEach(s => $(s).oninput = renderClaims);
views.claims = renderClaims;

/* ---------- argument map ---------- */
views.map = () => {
  const N = (S.argmap || {nodes: []}).nodes;
  const kids = id => N.filter(n => n.parent === id);
  const node = n => `<div class="anode t-${n.type}"><div><span class="tag t-${n.type}">${n.type}</span> <b>${esc(n.text)}</b> <span class="muted small-text">— ${esc(n.by || "")}</span></div>
     <div class="st">Assessment: ${esc(n.status || "")}${n.depends_on ? " · depends on " + n.depends_on.join(", ") : ""}</div>
     ${(n.claims || []).length ? `<div class="small-text">Claims: ${n.claims.map(id => `<a href="#" data-claim="${id}">${id}</a>`).join(" ")}</div>` : ""}
     ${kids(n.id).length ? `<div class="kids">${kids(n.id).map(node).join("")}</div>` : ""}</div>`;
  $("#argmap").innerHTML = N.filter(n => !n.parent).map(node).join("") + `<p class="muted small-text">${esc(S.argmap?.note || "")}</p>`;
  wireCards($("#argmap"));
};

/* ---------- sources ---------- */
const textList = Object.values(LIB.texts);
$("#srclist").innerHTML = textList.map(t => `<div class="src-item" data-open="${t.id}"><b>${esc(t.author)}</b><br>${esc(t.work)} <span class="muted small-text">${esc(t.date)}</span></div>`).join("");
$$("#srclist .src-item").forEach(el => el.onclick = () => openText(el.dataset.open));
$("#catalogue").innerHTML = (LIB.catalogue.works || []).map(w => `<div class="cat-item"><b>${esc(w.author)}</b>, ${esc(w.title)} <span class="muted">(${esc(w.date)}, ${esc(w.status)})</span>
  ${w.editions.map(e => `<div class="small-text">· ${esc(e.label)} <span class="rights">${esc(e.rights)}</span> ${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">link</a>` : ""} ${e.note ? `<span class="muted">${esc(e.note)}</span>` : ""}</div>`).join("")}</div>`).join("") +
  `<h4>Secondary literature</h4>` + (LIB.catalogue.secondary || []).map(s => `<div class="cat-item small-text">${esc(s.ref)} <span class="rights">${esc(s.rights)}</span> ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">link</a>` : ""}</div>`).join("");
function openText(id, sec, find) {
  const t = LIB.texts[id];
  show("sources");
  if (!t) { $("#reader").innerHTML = `<p>This text is not stored locally (in copyright or not yet collected). See the catalogue on the left for the citation and links.</p>`; return; }
  const tr = t.translations[0], map = t.sections_map || {}, gsec = t.original.sections || null;
  // group English paragraphs by McGuckin section; show the Greek of that section beside them when the edition is split
  const groups = [];
  tr.paras.forEach((p, i) => { const k = map[i] || ""; const g = groups[groups.length - 1]; if (g && g.k === k) g.idx.push(i); else groups.push({k, idx: [i]}); });
  const usedG = new Set();
  const paras = groups.map(g => {
    const gk = gsec && gsec[g.k] && !usedG.has(g.k) ? (usedG.add(g.k), gsec[g.k]) : "";
    return `<div class="par ${gsec ? "" : "single"}" data-sec="${esc(g.k)}"><div class="ecol">${g.idx.map(i => `<div class="epara" data-i="${i}">${map[i] && map[i] !== "title" ? `<div class="sec">${esc((t.section_label || "McGuckin §").trim())} ${esc(map[i])}${t.pg_columns && t.pg_columns[map[i]] ? " · " + esc(t.pg_columns[map[i]]) : ""}</div>` : ""}${esc(tr.paras[i])} <button class="small ghost" data-save="${i}">Save quotation</button></div>`).join("")}</div>${gsec ? `<div class="greekblock">${esc(gk)}</div>` : ""}</div>`;
  }).join("");
  $("#reader").innerHTML = `<h2>${esc(t.author)}, ${esc(t.work)}</h2><div class="muted">${esc(t.date)} · ${esc(t.language)} · ${esc(t.status)}</div>
    <div class="prov"><b>Original:</b> ${esc(t.original.edition)}. ${esc(t.original.licence)}.<br>${esc(t.original.edition_note)} ${esc(t.original.sections_note || "")}<br>
    <b>English:</b> ${esc(tr.label)}. ${esc(tr.kind)}. Licence: ${esc(tr.licence)}.<br>${esc(t.sections_note || "")}<br>
    Source: <a href="${esc(t.source_url)}" target="_blank" rel="noopener">${esc(t.source_url)}</a> (fetched ${esc(t.fetched)}).
    ${esc(t.translations_note || "For the published scholarly translations (McGuckin, Wickham, McEnerney), see the catalogue. They are cited, not copied.")}</div>
    <div class="tbar"><input type="search" id="rfind" placeholder="Find in this text (English or Greek)…"></div>
    ${gsec ? `<h3>English and ${esc(t.original.lang_name || "Greek")}, by section</h3>` : "<h3>English, by paragraph</h3>"}${paras}
    ${gsec || !t.original.text ? "" : `<h3>${esc(t.original.heading || "Greek (Migne, PG 77)")}</h3><div class="greekblock" id="greekblock">${esc(t.original.text)}</div>`}
    ${t.translations.slice(1).map(x => `<h3>${esc(x.label)}</h3><div class="small-text muted">${esc(x.kind)}. Licence: ${esc(x.licence)}.</div>${x.paras.map(p => `<div class="epara">${esc(p)}</div>`).join("")}`).join("")}`;
  $$("#reader button[data-save]").forEach(b => b.onclick = () => {
    const sel = String(getSelection()).trim();
    const i = +b.dataset.save, text = sel && tr.paras[i].includes(sel) ? sel : tr.paras[i];
    st.quotes.push({source: id, para: i, sec: map[i] || "", text, cite: `${t.author}, ${t.work}, ${t.section_label || "McGuckin §"}${map[i] || "?"} (${tr.label}; ${t.source_url})`, at: new Date().toISOString()});
    save(); toast("Quotation saved to your notebook, with its citation");
  });
  $("#rfind").oninput = e => highlightIn($("#reader"), e.target.value);
  if (find) {
    const f = norm(find.slice(0, 40));
    const hit = $$("#reader .epara").find(p => norm(p.textContent).includes(f)) || $$("#reader .greekblock").find(p => norm(p.textContent).includes(f));
    const target = hit || $$("#reader .par").find(p => p.dataset.sec === sec);
    if (target) { target.classList.add("flash"); target.scrollIntoView({block: "center"}); }
    if (hit) highlightIn(hit, find);
  } else window.scrollTo(0, 0);
}
function highlightIn(root, q) {
  $$("mark", root).forEach(m => m.replaceWith(m.textContent));
  root.normalize();
  if (!q || q.length < 2) return;
  const nq = norm(q);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  while (walker.nextNode()) { const n = walker.currentNode; const i = norm(n.nodeValue).indexOf(nq); if (i >= 0) hits.push([n, i]); }
  hits.forEach(([n, i]) => { // NFD normalisation can shift offsets on accented Greek; map by scanning
    const raw = n.nodeValue; let pos = -1;
    for (let k = 0; k < raw.length; k++) if (norm(raw.slice(k)).startsWith(nq)) { pos = k; break; }
    if (pos < 0) return;
    let end = pos; while (end < raw.length && norm(raw.slice(pos, end)).length < nq.length) end++;
    const r = document.createRange(); r.setStart(n, pos); r.setEnd(n, end);
    const m = document.createElement("mark"); r.surroundContents(m);
  });
  const first = $("mark", root); if (first) first.scrollIntoView({block: "center"});
}
$("#ssearch").oninput = e => {
  const q = norm(e.target.value.trim());
  if (q.length < 3) { $("#sresults").innerHTML = ""; return; }
  const out = [];
  textList.forEach(t => {
    t.translations[0].paras.forEach((p, i) => { const k = norm(p).indexOf(q); if (k >= 0) out.push({t, i, snip: p.slice(Math.max(0, k - 50), k + 90)}); });
    const g = t.original.text, k = norm(g).indexOf(q);
    if (k >= 0) out.push({t, i: -1, snip: g.slice(Math.max(0, k - 40), k + 80)});
  });
  $("#sresults").innerHTML = out.slice(0, 40).map((r, j) => `<div class="sres" data-j="${j}"><b>${esc(r.t.work)}</b>${r.i >= 0 ? ` ¶${r.i}` : " (Greek)"}<br><span class="${r.i < 0 ? "greek" : ""}">…${esc(r.snip)}…</span></div>`).join("") || `<p class="muted">No matches.</p>`;
  $$("#sresults .sres").forEach(el => el.onclick = () => { const r = out[+el.dataset.j]; openText(r.t.id, "", e.target.value.trim()); highlightIn($("#reader"), e.target.value.trim()); });
};
views.sources = () => {};

/* ---------- study ---------- */
let curMod = null;
function renderCourse() {
  $("#course").innerHTML = MODS.course.map(m => `<button data-m="${m.id}" class="${MODS.built[m.id] ? "" : "todo"} ${curMod === m.id ? "on" : ""}"><span class="n">${m.n}</span>${esc(m.title)}${MODS.built[m.id] ? (st.modDone[m.id] ? " ✓" : "") : " <small>(to build)</small>"}</button>`).join("");
  $$("#course button").forEach(b => b.onclick = () => { curMod = b.dataset.m; renderCourse(); renderModule(); });
}
function renderModule() {
  const m = MODS.built[curMod], c = MODS.course.find(x => x.id === curMod);
  if (!m) {
    $("#module").innerHTML = `<h2>${c ? c.n + ". " + esc(c.title) : "Choose a module"}</h2>` + (c ? `<p>Not built yet. Debate moments to start from (unchecked leads): ${c.leads.map(t => `<a href="#" data-t="${toSec(t)}">${t}</a>`).join(", ") || "none"}.</p>` : `<p class="muted">Built so far: modules 2 (the historical Nestorius), 3 (Cyril and Ephesus), 4 (the Twelve Anathemas), 5 (Formula of Reunion), 6 (Letters to Acacius and Eulogius), 7 (Letters to Succensus), 8 (Eutyches and the councils of 448-449), 9 (Leo's Tome), 10 (the Chalcedonian Definition), 11 (Theodoret and Ibas), 12 (Ambrose, Proclus and Theodotus), 13 (Dioscorus, Timothy and Severus) and 14 (Constantinople II). Pick one from the list.</p>`);
    wireCards($("#module")); return;
  }
  const A = st.answers[m.id] || (st.answers[m.id] = {comp: [], ana: [], assign: ""});
  const rev = st.revealed[m.id] || {};
  const allComp = m.comprehension.every((_, i) => (A.comp[i] || "").trim().length > 10);
  const allAna = m.analytical.every((_, i) => (A.ana[i] || "").trim().length > 30);
  const qs = (arr, kind, model) => arr.map((q, i) => `<div class="q"><b>${i + 1}.</b> ${esc(q)}<textarea data-ans="${kind}" data-i="${i}" placeholder="Your answer…">${esc((A[kind] || [])[i] || "")}</textarea>
     ${rev[kind] && model ? `<div class="model"><b>Model answer:</b> ${esc(model[i] || "")}<br><span class="small-text">How did you do?
       ${["got it", "partly", "missed"].map(x => `<label><input type="radio" name="sm-${m.id}-${kind}-${i}" data-sm="${kind}-${i}" value="${x}" ${(st.selfmark[m.id] || {})[kind + "-" + i] === x ? "checked" : ""}> ${x}</label>`).join(" ")}</span></div>` : ""}</div>`).join("");
  $("#module").innerHTML = `<h2>${m.number}. ${esc(m.title)}</h2>
   <h3>Learning objectives</h3><ul>${m.objectives.map(o => `<li>${esc(o)}</li>`).join("")}</ul>
   <h3>Debate segments</h3><ul>${m.segments.map(s => `<li><a href="#" data-t="${toSec(s.t)}">${s.t}</a> ${esc(s.label)} <span class="small-text">${s.claims.map(id => `<a href="#" data-claim="${id}">${id}</a>`).join(" ")}</span></li>`).join("")}</ul>
   <h3>Historical background</h3><p>${esc(m.background)}</p>
   <h3>Required readings, in order</h3><ol>${m.readings.map((r, i) => `<li><label><input type="checkbox" data-read="${m.id}-${i}" ${st.readings[m.id + "-" + i] ? "checked" : ""}> ${esc(r.text)}</label> ${LIB.texts[r.source_id] ? `<a href="#" data-open="${r.source_id}">open</a>` : `<span class="muted small-text">(linked in the catalogue)</span>`}<br><span class="small-text muted">${esc(r.note)}</span></li>`).join("")}</ol>
   <h3>Optional academic reading</h3><ul>${m.optional.map(o => `<li>${esc(o)}</li>`).join("")}</ul>
   <h3>Technical vocabulary</h3><dl>${m.vocabulary.map(v => `<dt class="greek"><b>${esc(v.term)}</b></dt><dd>${esc(v.gloss)}</dd>`).join("")}</dl>
   <h3>Comprehension questions</h3>${qs(m.comprehension, "comp", m.model_answers.comprehension)}
   <button data-reveal="comp" ${allComp ? "" : "disabled"}>${rev.comp ? "Model answers shown" : allComp ? "Show model answers" : "Answer all five to unlock model answers"}</button>
   <h3>Advanced analytical questions</h3>${qs(m.analytical, "ana", null)}
   <button data-reveal="ana" ${allAna ? "" : "disabled"}>${rev.ana ? "Guidance shown" : allAna ? "Show marking guidance" : "Answer all five (a few sentences each) to unlock guidance"}</button>
   ${rev.ana ? `<div class="model">${esc(m.model_answers.analytical_guidance)}</div>` : ""}
   <h3>The strongest arguments from each side</h3><div class="sides"><div><b>Chalcedonian (Eastern Orthodox)</b><ul>${m.arguments.chalcedonian.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div><div><b>Oriental Orthodox (miaphysite)</b><ul>${m.arguments.miaphysite.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div></div>
   <h3>Common mistakes</h3><ul>${m.mistakes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
   <h3>Written assignment</h3><p>${esc(m.assignment)}</p><textarea data-assign style="min-height:200px">${esc(A.assign || "")}</textarea><div class="small-text muted" id="wc"></div>
   <h3>Self-assessment checklist</h3>${m.checklist.map((x, i) => `<div><label><input type="checkbox" data-check="${m.id}-${i}" ${st.checklist[m.id + "-" + i] ? "checked" : ""}> ${esc(x)}</label></div>`).join("")}
   <p><label><input type="checkbox" id="modDone" ${st.modDone[m.id] ? "checked" : ""}> I have finished this module (adds it to the revision schedule)</label></p>`;
  wireCards($("#module"));
  const wc = () => $("#wc").textContent = ((A.assign || "").trim().split(/\s+/).filter(Boolean).length) + " words";
  wc();
  $$("textarea[data-ans]").forEach(t => t.oninput = () => { (A[t.dataset.ans] = A[t.dataset.ans] || [])[+t.dataset.i] = t.value; save(); });
  $$("textarea[data-ans]").forEach(t => t.onchange = renderModule);
  $("textarea[data-assign]").oninput = e => { A.assign = e.target.value; save(); wc(); };
  $$("button[data-reveal]").forEach(b => b.onclick = () => { (st.revealed[m.id] = st.revealed[m.id] || {})[b.dataset.reveal] = true; save(); renderModule(); });
  $$("input[data-sm]").forEach(r => r.onchange = () => { (st.selfmark[m.id] = st.selfmark[m.id] || {})[r.dataset.sm] = r.value; save(); });
  $$("input[data-read]").forEach(c => c.onchange = () => { st.readings[c.dataset.read] = c.checked; save(); });
  $$("input[data-check]").forEach(c => c.onchange = () => { st.checklist[c.dataset.check] = c.checked; save(); });
  $("#modDone").onchange = e => { st.modDone[m.id] = e.target.checked ? new Date().toISOString().slice(0, 10) : null; save(); renderCourse(); };
}
views.study = () => { if (!curMod) curMod = "07-succensus"; renderCourse(); renderModule(); };

/* ---------- notebook ---------- */
function newNote(o = {}) {
  st.notes.unshift(Object.assign({id: Date.now().toString(36), kind: "note", text: "", tags: [], created: new Date().toISOString()}, o));
  save(); renderNotes(); setTimeout(() => { const t = $("#notes textarea"); if (t) t.focus(); }, 50);
}
$("#nbNew").onclick = () => newNote();
$("#nbQ").onclick = () => newNote({kind: "question", tags: ["research-question"]});
$("#nbsearch").oninput = () => renderNotes();
function renderNotes() {
  const q = norm($("#nbsearch").value);
  const list = st.notes.filter(n => !q || norm(n.text + " " + n.tags.join(" ")).includes(q));
  const qlist = st.quotes.filter(x => !q || norm(x.text + x.cite).includes(q));
  $("#notes").innerHTML = list.map(n => `<div class="note" data-id="${n.id}"><div class="meta">
      <b>${n.kind === "question" ? "Research question" : "Note"}</b>
      ${n.t != null ? `<a href="#" data-t="${n.t}">▶ ${fmt(n.t)}</a>` : ""} ${n.claim ? `<a href="#" data-claim="${n.claim}">${n.claim}</a>` : ""}
      <span>${new Date(n.created).toLocaleString()}</span>
      <input type="text" data-tags value="${esc(n.tags.join(", "))}" placeholder="tags, comma separated" style="flex:1;min-width:120px">
      <button class="small ghost" data-del>Delete</button></div>
      <textarea data-text placeholder="Write here…">${esc(n.text)}</textarea></div>`).join("") +
    (qlist.length ? `<h3>Saved quotations</h3>` + qlist.map((x, i) => `<div class="note"><div>“${esc(x.text)}”</div><div class="meta">${esc(x.cite)} <button class="small ghost" data-qdel="${i}">Delete</button></div></div>`).join("") : "") ||
    `<p class="muted">No notes yet. Use “✎ Note at this time” in the player, the ✎ button on any claim, or “+ New note”.</p>`;
  wireCards($("#notes"));
  $$("#notes .note[data-id]").forEach(el => {
    const n = st.notes.find(x => x.id === el.dataset.id);
    $("textarea[data-text]", el).oninput = e => { n.text = e.target.value; save(); };
    $("input[data-tags]", el).onchange = e => { n.tags = e.target.value.split(",").map(s => s.trim()).filter(Boolean); save(); };
    $("button[data-del]", el).onclick = () => { if (confirm("Delete this note?")) { st.notes = st.notes.filter(x => x !== n); save(); renderNotes(); } };
  });
  $$("button[data-qdel]").forEach(b => b.onclick = () => { if (confirm("Delete this saved quotation?")) { st.quotes.splice(+b.dataset.qdel, 1); save(); renderNotes(); } });
}
views.notebook = renderNotes;
const download = (name, text, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
function notebookMarkdown() {
  let md = `# My Chalcedon notebook\n\n_Exported ${new Date().toLocaleString()}_\n\n## Notes and research questions\n\n`;
  st.notes.forEach(n => md += `### ${n.kind === "question" ? "Question" : "Note"}${n.t != null ? " at " + fmt(n.t) : ""}${n.claim ? " (" + n.claim + ")" : ""}\n${n.tags.length ? "Tags: " + n.tags.join(", ") + "\n" : ""}\n${n.text}\n\n`);
  if (st.quotes.length) { md += `## Saved quotations\n\n`; st.quotes.forEach(q => md += `> ${q.text}\n\n— ${q.cite}\n\n`); }
  const v = Object.entries(st.verdicts).filter(([, x]) => x);
  if (v.length) { md += `## My verdicts\n\n| Claim | My verdict | Studio verdict |\n|---|---|---|\n`; v.forEach(([id, x]) => md += `| ${id} | ${x} | ${(CLAIMS.find(c => c.id === id) || {}).verdict || ""} |\n`); }
  Object.entries(st.answers).forEach(([mid, a]) => { if (a.assign) md += `\n## Assignment: ${mid}\n\n${a.assign}\n`; });
  return md;
}
const mdToHtml = md => esc(md).replace(/^### (.*)$/gm, "<h3>$1</h3>").replace(/^## (.*)$/gm, "<h2>$1</h2>").replace(/^# (.*)$/gm, "<h1>$1</h1>")
  .replace(/^&gt; (.*)$/gm, "<blockquote>$1</blockquote>").replace(/\n\n/g, "<br><br>");
$("#exMd").onclick = () => download("chalcedon-notebook.md", notebookMarkdown(), "text/markdown");
$("#exDoc").onclick = () => download("chalcedon-notebook.doc", `<html><head><meta charset="utf-8"><title>Notebook</title></head><body style="font-family:Georgia">${mdToHtml(notebookMarkdown())}</body></html>`, "application/msword");
$("#exPdf").onclick = () => { $("#print").innerHTML = mdToHtml(notebookMarkdown()); window.print(); };
$("#backup").onclick = () => download(`chalcedon-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(st, null, 1), "application/json");
$("#restore").onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(txt => { const d = JSON.parse(txt); if (!confirm("Replace everything in this browser with the backup from this file?")) return; st = Object.assign(blank(), d); save(); toast("Restored"); renderNotes(); renderBookmarks(); })
    .catch(err => toast("That file could not be read: " + err.message));
};

/* ---------- dashboard ---------- */
views.dashboard = () => {
  const built = Object.values(MODS.built);
  const readTot = built.reduce((a, m) => a + m.readings.length, 0), readDone = Object.values(st.readings).filter(Boolean).length;
  const reviewed = CLAIMS.filter(c => st.reviewed[c.id]).length;
  const byV = {}; CLAIMS.forEach(c => byV[c.verdict] = (byV[c.verdict] || 0) + 1);
  const disputes = CLAIMS.filter(c => /Disputed|Unverified|Unsupported/.test(c.verdict) || /pending|unverified/i.test(c.status));
  let got = 0, part = 0, miss = 0; Object.values(st.selfmark).forEach(o => Object.values(o).forEach(x => x === "got it" ? got++ : x === "partly" ? part++ : miss++));
  const agree = Object.entries(st.verdicts).filter(([id, v]) => v && (CLAIMS.find(c => c.id === id) || {}).verdict === v).length;
  const mine = Object.values(st.verdicts).filter(Boolean).length;
  const sched = Object.entries(st.modDone).filter(([, d]) => d).map(([id, d]) => {
    const base = new Date(d), steps = [1, 3, 7, 21, 60];
    const next = steps.map(n => new Date(+base + n * 864e5)).find(x => x > new Date()) || new Date(+base + 120 * 864e5);
    return `<li>${esc(MODS.built[id]?.title || id)}: finished ${d}; next review <b>${next.toISOString().slice(0, 10)}</b></li>`;
  }).join("");
  const bar = (a, b) => `<div class="bar"><i style="width:${b ? Math.round(100 * a / b) : 0}%"></i></div>`;
  $("#dash").innerHTML = `<div class="dash">
   <div class="tile"><div class="muted">Modules built</div><div class="big">${built.length} / ${MODS.course.length}</div>${bar(built.length, MODS.course.length)}</div>
   <div class="tile"><div class="muted">Required readings done</div><div class="big">${readDone} / ${readTot}</div>${bar(readDone, readTot)}</div>
   <div class="tile"><div class="muted">Claims you have checked yourself</div><div class="big">${reviewed} / ${CLAIMS.length}</div>${bar(reviewed, CLAIMS.length)}<div class="small-text muted">Claims still to research in other modules: not yet counted.</div></div>
   <div class="tile"><div class="muted">Your verdicts</div><div class="big">${mine}</div><div class="small-text">${agree} agree with the studio's verdict. Disagreeing is fine: write down why in a note.</div></div>
   <div class="tile"><div class="muted">Quiz results (self-marked)</div><div class="big">${got} ✓ · ${part} ½ · ${miss} ✗</div></div>
   <div class="tile"><div class="muted">Studio verdicts so far</div>${Object.entries(byV).map(([v, n]) => `<div class="small-text"><span class="verdict ${vClass(v)}">${esc(v)}</span> ${n}</div>`).join("")}</div>
   <div class="tile" style="grid-column:1/-1"><div class="muted">Outstanding disputes and open checks</div><ul>${disputes.map(c => `<li><a href="#" data-claim="${c.id}">${c.id}</a> ${esc(c.summary.slice(0, 120))}… <span class="muted small-text">(${esc(c.status)})</span></li>`).join("")}</ul></div>
   <div class="tile" style="grid-column:1/-1"><div class="muted">Revision schedule</div>${sched ? `<ul>${sched}</ul>` : `<p class="small-text">Finish a module (tick the box at the bottom of it) to schedule reviews after 1, 3, 7, 21 and 60 days.</p>`}</div>
  </div>`;
  wireCards($("#dash"));
};

/* ---------- debate practice ---------- */
views.simulator = () => {
  const P = (S.prompts || []);
  const drillPool = CLAIMS.filter(c => (c.sources || []).some(s => s.excerpt_translation));
  const d = st.drill.cur != null ? drillPool[st.drill.cur % drillPool.length] : null;
  $("#sim").innerHTML = `<div class="tile"><h3>Works offline: misquotation drill</h3>
     <p class="small-text">You see what a debater said and what the source says. Decide the verdict yourself, then compare with the studio's assessment.</p>
     ${d ? `<div class="claim"><b>${esc(d.speaker)}, ${d.start}</b><blockquote>“${esc(d.quote.text)}”</blockquote>${(d.sources || []).filter(s => s.excerpt_translation).slice(0, 2).map(excerptHtml).join("")}
       <div class="mine">Your verdict: <select id="drillPick"><option value="">—</option>${VERDICTS.map(v => `<option>${v}</option>`).join("")}</select> <button id="drillCheck" class="small">Check</button></div>
       <div id="drillOut"></div></div>` : ""}
     <button id="drillNext">${d ? "Next passage" : "Start the drill"}</button> <span class="small-text muted">Score: ${st.drill.right || 0} / ${st.drill.tries || 0}</span></div>
   <div class="tile" style="margin-top:12px"><h3>Needs an AI session: debate practice prompts</h3>
     <p class="small-text">These run in <b>Claude Code</b> (the app you are using to build this studio). They need no extra API key or subscription beyond Claude Code itself. Open Claude Code in the <code>Chalcedon Research Studio</code> folder, then copy a prompt below and paste it in. The prompts tell Claude to use only this project's sources and to show you citations you can check here.</p>
     ${P.map((p, i) => `<details><summary>${esc(p.title)}</summary><pre class="prompt" id="pr${i}">${esc(p.text)}</pre><button class="small" data-copy="${i}">Copy prompt</button></details>`).join("") || `<p class="muted">No prompts found (prompts/*.md).</p>`}</div>`;
  wireCards($("#sim"));
  $("#drillNext").onclick = () => { st.drill.cur = Math.floor(Math.random() * drillPool.length); save(); views.simulator(); };
  if (d) $("#drillCheck").onclick = () => {
    const pick = $("#drillPick").value; if (!pick) return;
    st.drill.tries = (st.drill.tries || 0) + 1; if (pick === d.verdict) st.drill.right = (st.drill.right || 0) + 1; save();
    $("#drillOut").innerHTML = `<p><b>${pick === d.verdict ? "Same as the studio." : "Different from the studio."}</b> Studio verdict: <span class="verdict ${vClass(d.verdict)}">${esc(d.verdict)}</span></p><p>${esc(d.assessment)}</p>`;
  };
  $$("button[data-copy]").forEach(b => b.onclick = () => { navigator.clipboard.writeText(P[+b.dataset.copy].text).then(() => toast("Copied: paste it into Claude Code"), () => toast("Select the text and copy it by hand")); });
};

/* ---------- start ---------- */
views.debate = () => {};
renderTranscript(); renderBookmarks();
const startView = (location.hash || "#debate").slice(1);
show(["debate","claims","map","sources","study","notebook","dashboard","simulator"].includes(startView) ? startView : "debate");
tick();
})();
