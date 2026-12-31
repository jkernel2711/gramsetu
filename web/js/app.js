/* GramSetu front-end — vanilla JS, hash-routed. */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = localStorage.gs_lang || 'en';
let META = null;
let token = sessionStorage.gs_token || '';
const t = k => (I[k] && (I[k][lang] || I[k].en)) || k;
const nm = o => (o && (o[lang] || o.en)) || '';
const gtitle = g => (lang === 'te' && g.title_te) ? g.title_te : g.title;
const cat = id => META.cats.find(c => c.id === id) || META.cats[META.cats.length - 1];
const svc = id => META.services.find(s => s.id === id);
const ward = n => nm(META.wards.find(w => w.id === +n)) || ('#' + n);
const fmt = iso => iso ? new Date(iso).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtShort = iso => new Date(iso).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short' });
const voted = () => JSON.parse(localStorage.gs_voted || '[]');

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {} };
  if (opts.body) { o.body = JSON.stringify(opts.body); o.headers['Content-Type'] = 'application/json'; }
  if (token) o.headers['X-Token'] = token;
  const r = await fetch('/api' + path, o);
  if (!r.ok) {
    if (r.status === 401 && token) { token = ''; sessionStorage.removeItem('gs_token'); }
    let d = ''; try { d = (await r.json()).detail; } catch { }
    const e = new Error(typeof d === 'string' ? d : t('err')); e.status = r.status; throw e;
  }
  return opts.raw ? r : r.json();
}
function toast(m) { const e = $('#toast'); e.textContent = m; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2400); }
function openModal(html) { $('#mbox').innerHTML = `<button class="x" aria-label="close" onclick="closeModal()">×</button>` + html; $('#modal').classList.remove('hide'); }
function closeModal() { $('#modal').classList.add('hide'); }
$('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

const badge = s => `<span class="badge b-${s}">${t('status_' + s)}</span>`;
const empty = () => `<div class="empty">${t('none')}</div>`;
const initials = n => n.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

/* ---------- shell ---------- */
const ROUTES = [['home', 'nav_home'], ['problems', 'nav_problems'], ['board', 'nav_board'], ['services', 'nav_services'], ['volunteers', 'nav_vol'], ['track', 'nav_track']];
function drawShell() {
  document.documentElement.lang = lang;
  $('#vname').textContent = nm(META.village);
  $('#fvil').textContent = nm(META.village);
  const cur = (location.hash.slice(2) || 'home').split('/')[0];
  $('#nav').innerHTML = ROUTES.map(([r, k]) => `<a class="nl ${cur === r ? 'on' : ''}" href="#/${r}">${t(k)}</a>`).join('') +
    `<a class="nl ${cur === 'admin' ? 'on' : ''}" href="#/admin">${t('nav_admin')}</a>
     <a class="btn sm alt" href="#/file" style="margin-left:6px">${t('nav_file')}</a>
     <div class="langsw"><button class="${lang === 'en' ? 'on' : ''}" onclick="setLang('en')">EN</button><button class="${lang === 'te' ? 'on' : ''}" onclick="setLang('te')">తెలుగు</button></div>
     <button class="themebtn" onclick="toggleTheme()" aria-label="Theme">${document.documentElement.dataset.theme === 'dark' ? '☀️' : '🌙'}</button>`;
  const TB = [['home', '🏠', 'nav_home'], ['problems', '📊', 'nav_problems'], ['file', '➕', 'nav_file'], ['services', '🧾', 'nav_services'], ['volunteers', '🤝', 'nav_vol']];
  $('#tabbar').innerHTML = TB.map(([r, i, k]) => `<a href="#/${r}" class="${cur === r ? 'on' : ''}"><span>${i}</span>${t(k).split(' ')[0]}</a>`).join('');
  $('#fab').textContent = t('fab');
}
function toggleTheme() { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; localStorage.gs_theme = d; drawShell(); }
function setLang(l) { lang = l; localStorage.gs_lang = l; drawShell(); route(); }
$('#burger').onclick = () => $('#nav').classList.toggle('open');
$('#fab').onclick = openComplaint;

/* ---------- router ---------- */
const V = {};
async function route() {
  $('#nav').classList.remove('open');
  const [name, arg] = (location.hash.slice(2) || 'home').split('/');
  drawShell();
  const view = V[name] || V.home;
  $('#app').innerHTML = '<div class="sk"><i></i><i></i><i></i></div>';
  try { await view(arg ? decodeURIComponent(arg) : ''); } catch (e) { $('#app').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
  enhance();
}
/* count-up numbers, staggered reveal, animated bars */
function enhance() {
  const app = $('#app'), io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
  app.querySelectorAll('.card,.tile,.issue,.hero,.sect-h,.page-h,.toolbar').forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = Math.min(i % 8, 7) * 55 + 'ms'; io.observe(el); });
  app.querySelectorAll('.stat b').forEach(b => {
    const m = b.textContent.match(/^(\d+(?:\.\d+)?)(.*)$/); if (!m) return;
    const end = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    (function tick(n) { const k = Math.min(1, (n - t0) / 900), v = end * (1 - Math.pow(1 - k, 3)); b.textContent = v.toFixed(dec) + m[2]; if (k < 1) requestAnimationFrame(tick); })(t0);
  });
  app.querySelectorAll('.ring').forEach(r => { const p = r.dataset.p; r.style.setProperty('--p', 0); requestAnimationFrame(() => requestAnimationFrame(() => { r.style.transition = '--p 1s'; r.style.setProperty('--p', p); })); });
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const cols = ['#f2a024', '#23834f', '#34a066', '#e8890c', '#5b9bd5', '#c63b2b'];
  for (let i = 0; i < 60; i++) {
    const c = document.createElement('i'); c.className = 'confetti';
    c.style.cssText = `left:${Math.random() * 100}vw;background:${cols[i % 6]};--dx:${(Math.random() - .5) * 240}px;animation-duration:${1.6 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s;border-radius:${i % 3 ? '2px' : '50%'}`;
    document.body.appendChild(c); setTimeout(() => c.remove(), 4000);
  }
}
window.addEventListener('hashchange', route);

/* ---------- reusable pieces ---------- */
function issueRow(g, opt = {}) {
  const c = cat(g.cat), v = voted().includes(g.id);
  return `<div class="issue st-${g.status}">
    <div class="ic">${c.icon}</div>
    <div class="mid"><a href="#/track/${g.id}"><b>${esc(gtitle(g))}</b></a>
      <div class="meta"><span>${g.id}</span><span>${nm(c)}</span><span>${ward(g.ward)}</span><span>${fmtShort(g.created)}</span>
      ${badge(g.status)}${g.overdue ? `<span class="badge b-overdue">${t('overdue')}</span>` : ''}${g.priority === 'urgent' ? `<span class="badge b-urgent">${t('p_urgent')}</span>` : ''}</div></div>
    ${opt.noVote ? '' : `<button class="vote ${v ? 'done' : ''}" data-id="${g.id}" ${v ? 'disabled' : ''}>▲ <span>${g.upvotes}</span><small>${t('votes')}</small></button>`}
  </div>`;
}
function bindVotes(root = document) {
  root.querySelectorAll('.vote:not(.done)').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/grievances/${b.dataset.id}/upvote`, { method: 'POST' });
      localStorage.gs_voted = JSON.stringify([...voted(), b.dataset.id]);
      b.classList.add('done', 'pop'); b.disabled = true; b.querySelector('span').textContent = r.upvotes; toast(t('voted'));
    } catch (e) { toast(e.message); }
  });
}
function stat(n, label, cls = '') { return `<div class="card stat ${cls}"><b>${n}</b><span>${label}</span></div>`; }
function catOptions(sel = '') { return META.cats.map(c => `<option value="${c.id}" ${sel === c.id ? 'selected' : ''}>${c.icon} ${nm(c)}</option>`).join(''); }
function wardOptions(sel = 0) { return META.wards.map(w => `<option value="${w.id}" ${+sel === w.id ? 'selected' : ''}>${nm(w)}</option>`).join(''); }
function timeline(tl, labeler = s => t('status_' + s)) {
  return `<ul class="tl">${[...tl].reverse().map(e => `<li class="${e.status === 'rejected' ? 'rej' : ''}"><b>${labeler(e.status)}</b>${esc(e.note)}<br><span>${fmt(e.t)} · ${esc(e.by)}</span></li>`).join('')}</ul>`;
}
function stackBar(p, i, r) {
  const tot = p + i + r || 1;
  return `<div class="stack"><i class="s-r" style="width:${r / tot * 100}%"></i><i class="s-i" style="width:${i / tot * 100}%"></i><i class="s-p" style="width:${p / tot * 100}%"></i></div>`;
}
function trackBox() {
  return `<form class="trackbox" onsubmit="event.preventDefault();location.hash='#/track/'+encodeURIComponent(this.id.value.trim())">
    <h3>${t('track_h')}</h3><div class="in"><input name="id" id="tid" placeholder="${t('track_ph')}" required><button class="btn">${t('track_btn')}</button></div>
    <p class="small muted" style="margin:8px 0 0">${t('track_hint')}</p></form>`;
}

/* ---------- HOME ---------- */
V.home = async () => {
  const [s, p, res, notes] = await Promise.all([api('/stats'), api('/problems'), api('/grievances?status=resolved'), api('/notices')]);
  const top = [...p.cats].sort((a, b) => (b.pending + b.in_progress) - (a.pending + a.in_progress)).slice(0, 4);
  $('#app').innerHTML = `
  <section class="hero"><div>
      <span class="tag">${t('hero_tag')}</span><h1>${t('hero_h')}</h1><p>${t('hero_p')}</p>
      <div class="actions"><a class="btn alt lg" href="#/file">${t('raise')}</a><a class="btn ghost lg" href="#/services">${t('apply_svc')}</a></div>
    </div>${trackBox()}</section>

  <section class="grid g4 keep sect">
    ${stat(s.total, t('s_total'))}${stat(s.pending, t('s_pending'), 'amber')}<div class="card stat"><div class="ringbox"><div class="ring" data-p="${s.rate}"><b>${s.rate}%</b></div><span>${t('s_rate')}</span></div></div>${stat(s.overdue, t('s_overdue'), 'warn')}
  </section>

  <section class="grid g4 sect">
    <a class="tile" href="#/problems"><div class="ic">📊</div><div><b>${t('q_problems')}</b><span>${t('q_problems_s')}</span></div></a>
    <a class="tile" href="#/board"><div class="ic">🗳️</div><div><b>${t('q_board')}</b><span>${t('q_board_s')}</span></div></a>
    <a class="tile" href="#/volunteers"><div class="ic">🤝</div><div><b>${t('q_vol')}</b><span>${t('q_vol_s')}</span></div></a>
    <a class="tile" href="#" onclick="openComplaint();return false"><div class="ic">📮</div><div><b>${t('q_complaint')}</b><span>${t('q_complaint_s')}</span></div></a>
  </section>

  <section class="sect"><div class="sect-h"><h2>${t('pending_now')}</h2><a href="#/problems">${t('see_all')}</a></div>
    <div class="grid g4">${top.map(c => { const m = cat(c.cat); return `<div class="card cat"><div class="h"><span class="e">${m.icon}</span><b>${nm(m)}</b></div>
      <div class="nums"><div><b>${c.pending + c.in_progress}</b><span>${t('s_pending')}</span></div><div><b>${c.resolved}</b><span>${t('s_resolved')}</span></div><div><b>${c.total}</b><span>${t('total')}</span></div></div>
      ${stackBar(c.pending, c.in_progress, c.resolved)}</div>`; }).join('')}</div></section>

  <section class="sect grid g2" style="align-items:start">
    <div><div class="sect-h"><h2>${t('recent_fixed')}</h2></div><div class="list">${res.slice(0, 4).map(g => issueRow(g, { noVote: true })).join('') || empty()}</div></div>
    <div><div class="sect-h"><h2>${t('notices')}</h2></div><div class="card">${notes.map(n => `<div class="notice"><b>${esc(lang === 'te' && n.title_te ? n.title_te : n.title)}</b><span class="muted small">${esc(lang === 'te' && n.body_te ? n.body_te : n.body)}</span></div>`).join('') || empty()}</div></div>
  </section>

  <section class="sect"><h2>${t('how_h')}</h2><div class="grid g4">
    ${[1, 2, 3, 4].map(i => `<div class="card"><div class="avatar" style="margin-bottom:10px">${i}</div><b>${t('how' + i)}</b><p class="muted small">${t('how' + i + 's')}</p></div>`).join('')}</div></section>`;
  bindVotes();
};

/* ---------- FILE ISSUE ---------- */
let rec = null;
function micButton(targetId) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return '';
  return `<button type="button" class="mic" id="mic" data-t="${targetId}">${t('mic')}</button>`;
}
function bindMic() {
  const b = $('#mic'); if (!b) return;
  b.onclick = () => {
    if (rec) { rec.stop(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    rec = new SR(); rec.lang = lang === 'te' ? 'te-IN' : 'en-IN'; rec.interimResults = false;
    const el = $('#' + b.dataset.t);
    rec.onresult = e => { el.value = (el.value + ' ' + e.results[0][0].transcript).trim(); };
    rec.onend = () => { rec = null; b.classList.remove('on'); b.textContent = t('mic'); };
    rec.onerror = () => { };
    b.classList.add('on'); b.textContent = t('mic_stop'); rec.start();
  };
}
V.file = async () => {
  const pending = await api('/grievances?status=pending');
  $('#app').innerHTML = `<div class="page-h"><h1>${t('file_h')}</h1><p>${t('file_p')}</p></div>
  <form class="card" id="ff" style="max-width:760px">
    <div class="field"><label>${t('f_cat')}</label><div class="chips">${META.cats.map((c, i) => `<label class="chip"><input type="radio" name="cat" value="${c.id}" ${i === 0 ? 'required' : ''}><span>${c.icon} ${nm(c)}</span></label>`).join('')}</div></div>
    <div class="field"><label>${t('f_title')}</label><input name="title" id="ftitle" minlength="4" maxlength="140" required placeholder="${t('f_title_ph')}"></div>
    <div id="sim"></div>
    <div class="field" style="position:relative"><label>${t('f_desc')}</label><textarea name="description" id="fdesc" placeholder="${t('f_desc_ph')}"></textarea>${micButton('fdesc')}</div>
    <div class="row"><div class="field"><label>${t('f_ward')}</label><select name="ward">${wardOptions()}</select></div>
    <div class="field"><label>${t('f_prio')}</label><select name="priority"><option value="normal">${t('p_normal')}</option><option value="high">${t('p_high')}</option><option value="urgent">${t('p_urgent')}</option></select></div></div>
    <div class="row"><div class="field"><label>${t('f_name')}</label><input name="name" maxlength="80"></div>
    <div class="field"><label>${t('f_phone')}</label><input name="phone" inputmode="tel" maxlength="15"></div></div>
    <div class="field"><label class="check"><input type="checkbox" name="anon"> ${t('f_anon')}</label></div>
    <button class="btn lg">${t('f_submit')}</button>
  </form>`;
  bindMic();
  const f = $('#ff');
  const simCheck = () => {
    const c = f.cat.value, words = f.title.value.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const hits = !c || !words.length ? [] : pending.filter(g => g.cat === c && words.some(w => (g.title + g.title_te).toLowerCase().includes(w))).slice(0, 3);
    $('#sim').innerHTML = hits.length ? `<div class="similar"><b>${t('similar_h')}</b>${hits.map(g => issueRow(g)).join('')}</div>` : '';
    bindVotes($('#sim'));
  };
  f.title.oninput = simCheck; f.querySelectorAll('[name=cat]').forEach(r => r.onchange = simCheck);
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.cat.value) return toast(t('need_cat'));
    const b = f.querySelector('.btn'); b.disabled = true;
    try {
      const r = await api('/grievances', { method: 'POST', body: { title: f.title.value, cat: f.cat.value, ward: +f.ward.value, description: f.description.value, priority: f.priority.value, name: f.name.value, phone: f.phone.value, anon: f.anon.checked } });
      $('#app').innerHTML = doneCard(t('done_h'), t('done_p'), r.id, `<a class="btn" href="#/track/${r.id}">${t('track_now')}</a><a class="btn ghost" href="#/file" onclick="setTimeout(route,0)">${t('another')}</a>`);
    } catch (er) { toast(er.message); b.disabled = false; }
  };
};
function doneCard(h, p, id, actions) {
  setTimeout(confetti, 150);
  return `<div class="card done-card" style="max-width:560px;margin:30px auto"><div class="tick">✅</div><h2>${h}</h2><p class="muted">${p}</p><div class="big">${id}</div>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn ghost" onclick="navigator.clipboard&&navigator.clipboard.writeText('${id}');toast(t('copied'))">${t('copy')}</button>${actions}</div></div>`;
}

/* ---------- TRACK ---------- */
V.track = async id => {
  let out = '';
  if (id) {
    try {
      const r = await api('/track/' + encodeURIComponent(id));
      out = r.type === 'grievance' ? trackGrievance(r.item) : r.type === 'service' ? trackService(r.item) : trackComplaint(r.item);
    } catch (e) { out = `<div class="card empty">${e.status === 404 ? t('not_found') : esc(e.message)}</div>`; }
  }
  $('#app').innerHTML = `<div class="page-h"><h1>${t('track_h')}</h1><p>${t('track_hint')}</p></div><div style="max-width:720px">
    <form class="card" onsubmit="event.preventDefault();location.hash='#/track/'+encodeURIComponent(this.id.value.trim())" style="display:flex;gap:8px;margin-bottom:18px">
    <input name="id" value="${esc(id)}" placeholder="${t('track_ph')}" required><button class="btn">${t('track_btn')}</button></form>${out}</div>`;
  bindRating();
};
function trackGrievance(g) {
  const c = cat(g.cat);
  return `<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><span class="muted small">${t('issue')} · ${g.id}</span>${badge(g.status)}${g.overdue ? `<span class="badge b-overdue">${t('overdue')}</span>` : ''}</div>
    <h2>${c.icon} ${esc(gtitle(g))}</h2><p class="muted">${esc(g.description)}</p>
    <div class="kv"><div><small>${t('category')}</small>${nm(c)}</div><div><small>${t('ward')}</small>${ward(g.ward)}</div><div><small>${t('raised')}</small>${fmt(g.created)}</div>
    <div><small>${t('due')}</small>${fmt(g.due)}</div><div><small>${t('assigned')}</small>${esc(g.assigned) || t('not_assigned')}</div></div>
    <h3>${t('timeline')}</h3>${timeline(g.timeline)}
    ${g.status === 'resolved' ? (g.rating ? `<p class="muted">${t('your_rating')}: ${'★'.repeat(g.rating)}${'☆'.repeat(5 - g.rating)}</p>` :
      `<div class="card" style="background:var(--green-bg);box-shadow:none;margin-top:10px"><b>${t('rate_h')}</b><div class="stars" data-id="${g.id}">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}">★</button>`).join('')}</div></div>`) : ''}</div>`;
}
function bindRating() {
  const s = $('.stars'); if (!s) return;
  s.querySelectorAll('button').forEach(b => {
    b.onmouseenter = () => s.querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.n <= +b.dataset.n));
    b.onclick = async () => { try { await api(`/grievances/${s.dataset.id}/rate`, { method: 'POST', body: { rating: +b.dataset.n } }); toast(t('thanks')); route(); } catch (e) { toast(e.message); } };
  });
}
function stepper(item) {
  return `<div class="steps">${META.stages.map((s, i) => `<div class="step ${i <= item.stage && !item.rejected ? 'on' : ''} ${item.rejected && i === item.stage ? 'bad' : ''}"><i>${item.rejected && i === item.stage ? '✕' : i + 1}</i>${t('stage_' + s)}</div>`).join('')}</div>`;
}
function trackService(a) {
  const s = svc(a.service);
  return `<div class="card"><div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="muted small">${t('service')} · ${a.id}</span>${a.rejected ? badge('rejected') : ''}</div>
    <h2>${s.icon} ${nm(s)}</h2>${stepper(a)}
    <div class="kv"><div><small>${t('f_name')}</small>${esc(a.name)}</div><div><small>${t('ward')}</small>${ward(a.ward)}</div><div><small>${t('raised')}</small>${fmt(a.created)}</div><div><small>${t('due')}</small>${fmt(a.due)}</div></div>
    <h3>${t('timeline')}</h3>${timeline(a.timeline, st => st === 'rejected' ? t('status_rejected') : t('stage_' + st))}</div>`;
}
function trackComplaint(c) {
  return `<div class="card"><span class="muted small">${t('complaint')} · ${c.id}</span><h2>${fmt(c.created)}</h2><p>${badge2(c.status)}</p>
    <h3>${t('reply')}</h3><p class="${c.reply ? '' : 'muted'}">${esc(c.reply) || t('no_reply')}</p></div>`;
}
const badge2 = s => `<span class="badge b-${s}">${s === 'new' ? t('status_submitted') : s === 'read' ? t('status_acknowledged') : t('status_resolved')}</span>`;

/* ---------- SERVICES ---------- */
V.services = async () => {
  $('#app').innerHTML = `<div class="page-h"><h1>${t('svc_h')}</h1><p>${t('svc_p')}</p></div>
  <div class="grid g4">${META.services.map(s => `<button class="card svc" onclick="openService('${s.id}')"><span class="e">${s.icon}</span><b>${nm(s)}</b><small>${t('takes')} ~${s.days} ${t('days')}</small></button>`).join('')}</div>`;
};
function openService(id) {
  const s = svc(id), docs = lang === 'te' ? s.docs_te : s.docs_en;
  openModal(`<h2>${s.icon} ${nm(s)}</h2><p class="muted">${t('takes')} ~${s.days} ${t('days')}</p><h3>${t('docs')}</h3><ul>${docs.map(d => `<li>${d}</li>`).join('')}</ul>
  <form id="sf"><div class="row"><div class="field"><label>${t('f_name')}</label><input name="name" required minlength="2"></div><div class="field"><label>${t('f_phone')}</label><input name="phone" required inputmode="tel" minlength="10" maxlength="15"></div></div>
  <div class="field"><label>${t('f_ward')}</label><select name="ward">${wardOptions()}</select></div><div class="field"><label>${t('note')}</label><input name="note"></div>
  <button class="btn">${t('apply')}</button></form>`);
  $('#sf').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { const r = await api('/applications', { method: 'POST', body: { service: id, name: f.name.value, phone: f.phone.value, ward: +f.ward.value, note: f.note.value } });
      $('#mbox').innerHTML = `<button class="x" onclick="closeModal()">×</button>` + doneCard(t('svc_done'), t('done_p'), r.id, `<a class="btn" href="#/track/${r.id}" onclick="closeModal()">${t('track_now')}</a>`);
    } catch (er) { toast(er.message); }
  };
}

/* ---------- BOARD ---------- */
V.board = async () => {
  $('#app').innerHTML = `<div class="page-h"><h1>${t('board_h')}</h1><p>${t('board_p')}</p></div>
  <div class="pills" id="bp">${[['', 'status_all'], ['pending', 'status_pending'], ['resolved', 'status_resolved']].map(([v, k], i) => `<button data-v="${v}" class="${i ? '' : 'on'}">${t(k)}</button>`).join('')}</div>
  <div class="toolbar"><input class="grow" id="bq" placeholder="${t('search')}"><select id="bc"><option value="">${t('all_cats')}</option>${catOptions()}</select>
  <select id="bw"><option value="">${t('all_wards')}</option>${wardOptions(0)}</select>
  <select id="bs"><option value="">${t('status_all')}</option><option value="pending">${t('status_pending')}</option>${['submitted', 'acknowledged', 'in_progress', 'resolved', 'rejected'].map(s => `<option value="${s}">${t('status_' + s)}</option>`).join('')}</select>
  <select id="bo"><option value="new">${t('sort_new')}</option><option value="votes">${t('sort_votes')}</option></select></div><div class="list" id="bl"></div>`;
  if (sessionStorage.gs_cat) { $('#bc').value = sessionStorage.gs_cat; sessionStorage.removeItem('gs_cat'); }
  const load = async () => {
    const p = new URLSearchParams({ cat: $('#bc').value, ward: $('#bw').value || 0, status: $('#bs').value, q: $('#bq').value, sort: $('#bo').value });
    const rows = await api('/grievances?' + p); $('#bl').innerHTML = rows.map(g => issueRow(g)).join('') || empty(); bindVotes($('#bl'));
  };
  ['bc', 'bw', 'bs', 'bo'].forEach(i => $('#' + i).onchange = () => { document.querySelectorAll('#bp button').forEach(x => x.classList.toggle('on', x.dataset.v === $('#bs').value)); load(); });
  document.querySelectorAll('#bp button').forEach(b => b.onclick = () => { $('#bs').value = b.dataset.v; document.querySelectorAll('#bp button').forEach(x => x.classList.toggle('on', x === b)); load(); });
  let d; $('#bq').oninput = () => { clearTimeout(d); d = setTimeout(load, 250); };
  load();
};

/* ---------- PROBLEMS ---------- */
V.problems = async () => {
  const [s, p] = await Promise.all([api('/stats'), api('/problems')]);
  const maxW = Math.max(1, ...p.wards.map(w => w.pending)), maxT = Math.max(1, ...p.trend.flatMap(m => [m.raised, m.resolved]));
  $('#app').innerHTML = `<div class="page-h"><h1>${t('prob_h')}</h1><p>${t('prob_p')}</p></div>
  <div class="grid g4 keep">${stat(s.total, t('s_total'))}${stat(s.pending, t('s_pending'), 'amber')}${stat(s.resolved, t('s_resolved'))}${stat(s.overdue, t('s_overdue'), 'warn')}</div>
  <div class="grid g4 keep sect">${stat(s.rate + '%', t('s_rate'))}${stat(s.avg_days, t('s_avg'))}${stat(s.rating ? s.rating + ' ★' : '—', t('s_rating'))}${stat(s.volunteers, t('s_vol'))}</div>
  <section class="sect"><div class="sect-h"><h2>${t('by_cat')}</h2></div><div class="grid g3">${[...p.cats].sort((a, b) => (b.pending + b.in_progress) - (a.pending + a.in_progress)).map(c => { const m = cat(c.cat); return `
    <a class="card cat" href="#/board" onclick="sessionStorage.gs_cat='${c.cat}'" style="color:inherit"><div class="h"><span class="e">${m.icon}</span><b>${nm(m)}</b></div>
    <div class="nums"><div><b style="color:#b8741a">${c.pending}</b><span>${t('l_pending')}</span></div><div><b style="color:#2f6fb0">${c.in_progress}</b><span>${t('l_prog')}</span></div><div><b style="color:#2c7a4d">${c.resolved}</b><span>${t('l_done')}</span></div></div>
    ${stackBar(c.pending, c.in_progress, c.resolved)}${c.overdue ? `<div class="od">⚠ ${c.overdue} ${t('overdue_n')}</div>` : ''}</a>`; }).join('')}</div>
    <div class="legend"><span><i class="s-p"></i>${t('l_pending')}</span><span><i class="s-i"></i>${t('l_prog')}</span><span><i class="s-r"></i>${t('l_done')}</span></div></section>
  <section class="sect grid g2" style="align-items:start">
    <div class="card"><h2>${t('by_ward')}</h2>${p.wards.map(w => `<div class="hbar"><span>${ward(w.ward)}</span><div class="t"><i style="width:${w.pending / maxW * 100}%"></i></div><b>${w.pending}</b></div>`).join('')}</div>
    <div class="card"><h2>${t('trend')}</h2><div class="trend">${p.trend.map(m => `<div class="col"><div class="pair"><i style="height:${m.raised / maxT * 100}%" title="${m.raised}"></i><i style="height:${m.resolved / maxT * 100}%" title="${m.resolved}"></i></div><small>${new Date(m.month + '-01').toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { month: 'short' })}</small></div>`).join('')}</div>
    <div class="legend"><span><i class="s-p"></i>${t('l_raised')}</span><span><i class="s-r"></i>${t('l_done')}</span></div></div></section>
  <section class="sect"><div class="sect-h"><h2>${t('top_h')}</h2><a href="#/board">${t('see_all')}</a></div><div class="list">${p.top.map(g => issueRow(g)).join('') || empty()}</div></section>`;
  bindVotes();
};

/* ---------- VOLUNTEERS ---------- */
V.volunteers = async () => {
  const vols = await api('/volunteers');
  $('#app').innerHTML = `<div class="page-h" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h1>${t('vol_h')}</h1><p>${t('vol_p')}</p></div><div><button class="btn alt" onclick="openJoin()">${t('join')}</button></div></div>
  <h3>${t('emerg_h')}</h3><div class="emerg">${META.emergency.map(e => `<a href="tel:${e.num}"><b>${e.num}</b>${nm(e)}</a>`).join('')}</div>
  <div class="toolbar sect"><input class="grow" id="vq" placeholder="${t('search')}"><select id="vw"><option value="">${t('all_wards')}</option>${wardOptions(0)}</select></div>
  <div class="grid g3" id="vl"></div>`;
  const draw = () => {
    const q = $('#vq').value.toLowerCase(), w = +$('#vw').value;
    const rows = vols.filter(v => (!w || v.ward === w) && (!q || (v.name + v.skill).toLowerCase().includes(q)));
    $('#vl').innerHTML = rows.map(v => `<div class="card vol"><div class="top2"><div class="avatar">${esc(initials(v.name))}</div><div><b>${esc(v.name)}</b><div class="muted small">${esc(v.phone)}</div></div></div>
      <div class="tags"><span class="tag g">${ward(v.ward)}</span><span class="tag">${esc(v.skill)}</span></div><div class="muted small">🕒 ${esc(v.availability)}</div>
      <div class="acts"><a class="btn sm" href="tel:${esc(v.phone)}">${t('call')}</a><a class="btn sm ghost" target="_blank" rel="noopener" href="https://wa.me/91${esc(v.phone.replace(/\D/g, '').slice(-10))}">${t('wa')}</a></div></div>`).join('') || empty();
  };
  $('#vq').oninput = draw; $('#vw').onchange = draw; draw();
};
function openJoin() {
  openModal(`<h2>${t('join')}</h2><form id="jf"><div class="row"><div class="field"><label>${t('f_name')}</label><input name="name" required minlength="2"></div><div class="field"><label>${t('f_phone')}</label><input name="phone" required minlength="10" maxlength="15" inputmode="tel"></div></div>
  <div class="field"><label>${t('f_ward')}</label><select name="ward">${wardOptions()}</select></div><div class="field"><label>${t('skill')}</label><input name="skill" required placeholder="${t('skill_ph')}"></div>
  <div class="field"><label>${t('avail')}</label><input name="availability" placeholder="${t('avail_ph')}"></div><button class="btn">${t('join')}</button></form>`);
  $('#jf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { await api('/volunteers', { method: 'POST', body: { name: f.name.value, phone: f.phone.value, ward: +f.ward.value, skill: f.skill.value, availability: f.availability.value || 'Anytime' } }); closeModal(); toast(t('join_done')); } catch (er) { toast(er.message); } };
}

/* ---------- COMPLAINT BOX ---------- */
function openComplaint() {
  openModal(`<h2>📮 ${t('cb_h')}</h2><p class="muted small">${t('cb_p')}</p><form id="cf">
  <div class="field"><label>${t('cb_kind')}</label><select name="kind"><option value="general">${t('cb_gen')}</option><option value="official">${t('cb_off')}</option></select></div>
  <div class="field" style="position:relative"><label>${t('cb_msg')}</label><textarea name="message" id="cmsg" required minlength="5"></textarea>${micButton('cmsg')}</div>
  <div class="row" id="cwho"><div class="field"><label>${t('f_name')}</label><input name="name"></div><div class="field"><label>${t('f_phone')}</label><input name="phone" inputmode="tel"></div></div>
  <div class="field"><label class="check"><input type="checkbox" name="anon" id="canon"> ${t('cb_anon')}</label></div><button class="btn">${t('cb_send')}</button></form>`);
  bindMic();
  $('#canon').onchange = e => $('#cwho').classList.toggle('hide', e.target.checked);
  $('#cf').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { const r = await api('/complaints', { method: 'POST', body: { kind: f.kind.value, message: f.message.value, name: f.name.value, phone: f.phone.value, anon: f.anon.checked } });
      $('#mbox').innerHTML = `<button class="x" onclick="closeModal()">×</button>` + doneCard(t('cb_done'), t('cb_id'), r.id, `<a class="btn" href="#/track/${r.id}" onclick="closeModal()">${t('track_now')}</a>`);
    } catch (er) { toast(er.message); } };
}

/* ---------- ADMIN ---------- */
let adminTab = 'issues';
V.admin = async () => {
  if (!token) {
    $('#app').innerHTML = `<form class="card login" id="lf"><h2>${t('nav_admin')}</h2><div class="field"><label>${t('pin')}</label><input type="password" name="pin" inputmode="numeric" autofocus required></div>
    <button class="btn" style="width:100%">${t('login')}</button><p class="muted small center" style="margin:12px 0 0">${t('demo_pin')}</p></form>`;
    $('#lf').onsubmit = async e => { e.preventDefault();
      try { token = (await api('/admin/login', { method: 'POST', body: { pin: e.target.pin.value } })).token; sessionStorage.gs_token = token; route(); } catch { toast(t('bad_pin')); } };
    return;
  }
  const tabs = [['issues', 't_issues'], ['apps', 't_apps'], ['comp', 't_comp'], ['vol', 't_vol'], ['notice', 't_notice']];
  $('#app').innerHTML = `<div class="page-h" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center"><h1 style="margin:0">${t('adm_h')}</h1>
    <div style="display:flex;gap:8px"><button class="btn ghost" onclick="exportCsv()">${t('export')}</button><button class="btn danger" onclick="logout()">${t('logout')}</button></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="${adminTab === k ? 'on' : ''}" onclick="adminTab='${k}';route()">${t(l)}</button>`).join('')}</div><div id="ab"></div>`;
  try { await ADMIN[adminTab](); } catch (e) { if (e.status === 401) route(); else $('#ab').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
};
function logout() { token = ''; sessionStorage.removeItem('gs_token'); route(); }
async function exportCsv() {
  const r = await api('/admin/export.csv', { raw: true }); const b = await r.blob(); const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'gramsetu-grievances.csv'; a.click();
}
const ADMIN = {
  async issues() {
    const rows = await api('/admin/grievances'); window._ai = rows;
    $('#ab').innerHTML = `<div class="toolbar"><select id="as"><option value="">${t('status_all')}</option><option value="pending">${t('status_pending')}</option>${['submitted', 'acknowledged', 'in_progress', 'resolved', 'rejected'].map(s => `<option value="${s}">${t('status_' + s)}</option>`).join('')}</select>
      <select id="ac"><option value="">${t('all_cats')}</option>${catOptions()}</select><label class="check" style="flex:0 0 auto;align-items:center"><input type="checkbox" id="ao"> ${t('only_overdue')}</label></div><div class="tw"><table><thead><tr><th>ID</th><th>${t('issue')}</th><th>${t('ward')}</th><th>${t('status')}</th><th>${t('assigned')}</th><th>${t('due')}</th><th>${t('name')} / ${t('phone')}</th></tr></thead><tbody id="at"></tbody></table></div>`;
    const draw = () => {
      const s = $('#as').value, c = $('#ac').value, o = $('#ao').checked;
      const list = rows.filter(g => (!s || (s === 'pending' ? !['resolved', 'rejected'].includes(g.status) : g.status === s)) && (!c || g.cat === c) && (!o || g.overdue));
      $('#at').innerHTML = list.map(g => `<tr class="clk" onclick="editIssue('${g.id}')"><td>${g.id}</td><td><b>${esc(gtitle(g))}</b><br><span class="muted small">${cat(g.cat).icon} ${nm(cat(g.cat))} · ${g.upvotes} ▲</span></td><td>${ward(g.ward)}</td>
        <td>${badge(g.status)}${g.overdue ? ` <span class="badge b-overdue">${g.days_open}d</span>` : ''}</td><td>${esc(g.assigned) || '—'}</td><td>${fmtShort(g.due)}</td><td>${esc(g.name) || t('anonymous')}<br><span class="muted small">${esc(g.phone)}</span></td></tr>`).join('') || `<tr><td colspan="7">${empty()}</td></tr>`;
    };
    ['as', 'ac', 'ao'].forEach(i => $('#' + i).onchange = draw); draw();
  },
  async apps() {
    const rows = await api('/admin/applications');
    $('#ab').innerHTML = `<div class="tw"><table><thead><tr><th>ID</th><th>${t('service')}</th><th>${t('name')}</th><th>${t('ward')}</th><th>${t('status')}</th><th></th></tr></thead><tbody>${rows.map(a => { const s = svc(a.service); const last = a.stage >= META.stages.length - 1;
      return `<tr><td>${a.id}</td><td>${s.icon} ${nm(s)}</td><td>${esc(a.name)}<br><span class="muted small">${esc(a.phone)}</span></td><td>${ward(a.ward)}</td>
      <td>${a.rejected ? badge('rejected') : `<span class="badge b-${last ? 'resolved' : 'in_progress'}">${t('stage_' + META.stages[a.stage])}</span>`}</td>
      <td style="white-space:nowrap">${a.rejected || last ? '' : `<button class="btn sm" onclick="appAct('${a.id}','advance')">${t('advance')}</button> <button class="btn sm danger" onclick="appAct('${a.id}','reject')">${t('reject')}</button>`}</td></tr>`; }).join('') || `<tr><td colspan="6">${empty()}</td></tr>`}</tbody></table></div>`;
  },
  async comp() {
    const rows = await api('/admin/complaints'); window._ac = rows;
    $('#ab').innerHTML = `<div class="list">${rows.map(c => `<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px"><b>${c.id}</b>${badge2(c.status)}${c.kind === 'official' ? `<span class="badge b-high">${t('official_c')}</span>` : ''}<span class="muted small">${fmt(c.created)} · ${c.anon ? t('anonymous') : esc(c.name) + ' ' + esc(c.phone)}</span></div>
      <p>${esc(c.message)}</p>${c.reply ? `<p class="muted small"><b>${t('reply')}:</b> ${esc(c.reply)}</p>` : ''}<button class="btn sm ghost" onclick="replyComplaint('${c.id}')">${t('send_reply')}</button></div>`).join('') || empty()}</div>`;
  },
  async vol() {
    const rows = await api('/admin/volunteers');
    $('#ab').innerHTML = `<div class="tw"><table><thead><tr><th>${t('name')}</th><th>${t('phone')}</th><th>${t('ward')}</th><th>${t('skill')}</th><th></th></tr></thead><tbody>${rows.map(v => `<tr><td>${esc(v.name)}</td><td>${esc(v.phone)}</td><td>${ward(v.ward)}</td><td>${esc(v.skill)}</td>
      <td style="white-space:nowrap">${v.status === 'pending' ? `<span class="badge b-high">${t('pending_vol')}</span> <button class="btn sm" onclick="volAct(${v.id},'approve')">${t('approve')}</button> ` : ''}<button class="btn sm danger" onclick="volAct(${v.id},'delete')">${t('delete')}</button></td></tr>`).join('')}</tbody></table></div>`;
  },
  async notice() {
    const rows = await api('/notices');
    $('#ab').innerHTML = `<div class="grid g2" style="align-items:start"><form class="card" id="nf"><div class="field"><label>${t('n_title')}</label><input name="title" required></div><div class="field"><label>${t('n_title_te')}</label><input name="title_te"></div>
      <div class="field"><label>${t('n_body')}</label><textarea name="body"></textarea></div><div class="field"><label>${t('n_body_te')}</label><textarea name="body_te"></textarea></div><button class="btn">${t('post')}</button></form>
      <div class="card">${rows.map(n => `<div class="notice"><b>${esc(n.title)}</b><span class="muted small">${esc(n.body)}</span><br><button class="btn sm danger" style="margin-top:6px" onclick="delNotice(${n.id})">${t('delete')}</button></div>`).join('') || empty()}</div></div>`;
    $('#nf').onsubmit = async e => { e.preventDefault(); const f = e.target;
      await api('/admin/notices', { method: 'POST', body: { title: f.title.value, title_te: f.title_te.value, body: f.body.value, body_te: f.body_te.value } }); toast(t('updated')); route(); };
  },
};
function editIssue(id) {
  const g = window._ai.find(x => x.id === id);
  openModal(`<h2>${g.id}</h2><p><b>${esc(gtitle(g))}</b><br><span class="muted small">${esc(g.description)}</span></p><form id="ef">
  <div class="row"><div class="field"><label>${t('new_status')}</label><select name="status">${['submitted', 'acknowledged', 'in_progress', 'resolved', 'rejected'].map(s => `<option value="${s}" ${g.status === s ? 'selected' : ''}>${t('status_' + s)}</option>`).join('')}</select></div>
  <div class="field"><label>${t('assign_to')}</label><input name="assigned" list="offs" value="${esc(g.assigned)}"><datalist id="offs">${META.officials.map(o => `<option value="${o}">`).join('')}</datalist></div></div>
  <div class="field"><label>${t('remark')}</label><input name="note"></div><button class="btn">${t('save')}</button></form><h3 style="margin-top:18px">${t('timeline')}</h3>${timeline(g.timeline)}`);
  $('#ef').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { await api('/admin/grievances/' + id, { method: 'PATCH', body: { status: f.status.value, assigned: f.assigned.value, note: f.note.value } }); closeModal(); toast(t('updated')); route(); } catch (er) { toast(er.message); } };
}
async function appAct(id, action) { const note = action === 'reject' ? (prompt(t('remark')) || '') : ''; await api('/admin/applications/' + id, { method: 'PATCH', body: { action, note } }); toast(t('updated')); route(); }
function replyComplaint(id) {
  const c = window._ac.find(x => x.id === id);
  openModal(`<h2>${id}</h2><p>${esc(c.message)}</p><form id="rf"><div class="field"><label>${t('reply')}</label><textarea name="reply">${esc(c.reply)}</textarea></div><button class="btn">${t('send_reply')}</button></form>`);
  $('#rf').onsubmit = async e => { e.preventDefault(); await api('/admin/complaints/' + id, { method: 'PATCH', body: { status: 'resolved', reply: e.target.reply.value } }); closeModal(); toast(t('updated')); route(); };
}
async function volAct(id, a) { await api(`/admin/volunteers/${id}/${a}`, { method: 'POST' }); route(); }
async function delNotice(id) { await api('/admin/notices/' + id, { method: 'DELETE' }); route(); }

/* ---------- boot ---------- */
(async () => {
  try { META = await api('/meta'); } catch { $('#app').innerHTML = '<div class="empty">Server not reachable. Run OPEN.command</div>'; return; }
  route();
})();
