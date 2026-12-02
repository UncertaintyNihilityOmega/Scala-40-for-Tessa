'use strict';
/* =========================================================
   Machiavelli — interface and game flow for every mode:
   vs computer, pass & play, online with friends.
   Your turn is built as a private draft of the table (ui.work) and sent as one
   'play' action when you tap Done, so the host can check it in one go.
   ========================================================= */
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CPU_NAMES = ['Marco', 'Giulia', 'Nonna Pina', 'Zio Beppe'];
const LEVELS = ['easy', 'normal', 'hard'];
const MAXP = Mach.MAX;
const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
Net.peerPrefix = 'mach-tessa-';
const CODE_KEY = 'mach_code';

/* ---------- settings: language, cards, sound and name are shared with Scala 40 ---------- */
const SHARED = ['lang', 'skin', 'sound', 'anim', 'name'];
const DEF = { lang: (navigator.language || '').toLowerCase().startsWith('it') ? 'it' : 'en', skin: 'french', sound: true, anim: true, name: '', level: 'normal', nOpp: 2, sort: 'suit', hsN: 2, hsNames: ['', '', '', '', ''], hsCpu: 0, onCpu: 0, rules: Mach.PRESETS.classic, showRules: false };
const S = Object.assign({}, DEF, Store.ls('msettings') || {});
{ const sh = Store.ls('settings') || {}; SHARED.forEach(k => { if (sh[k] !== undefined) S[k] = sh[k]; }); }
S.rules = Mach.normRules(S.rules);
if (!Array.isArray(S.hsNames) || S.hsNames.length < MAXP) S.hsNames = (S.hsNames || []).concat(['', '', '', '', '']).slice(0, MAXP);
function saveSettings() {
  Store.ls('msettings', S);
  const sh = Store.ls('settings') || {}; SHARED.forEach(k => { sh[k] = S[k]; }); Store.ls('settings', sh);
}
I18N.lang = S.lang; Sfx.on = S.sound;

let G = null;
const ui = { sel: new Set(), orders: {}, busy: false, pending: false, view: 0, revealed: false, mySeat: 0, evSeen: 0, msg: '', sheet: null, msgSeen: 0, away: new Set(), turnKey: null, saved: null, home: true, work: null, newIds: new Set(), toldHow: false };
let ST = null;

/* ---------- seats & permissions ---------- */
const isClient = () => G && G.mode === 'online' && Net.role === 'client';
const isAuthority = () => G && (G.mode !== 'online' || Net.role === 'host');
function viewSeat() { if (!G) return 0; if (G.mode === 'online') return ui.mySeat; if (G.mode === 'hotseat') return ui.view; return 0; }
function handVisible() { const v = viewSeat(); if (!G || v < 0 || !G.players[v]) return false; return G.mode !== 'hotseat' || ui.revealed; }
function mySeatKind(i) { const p = G.players[i]; return isClient() ? p.cid === Net.cid : p.kind === 'human'; }
function canAct() { return !!G && !G.roundOver && !ui.busy && !ui.pending && G.cur === viewSeat() && handVisible() && mySeatKind(G.cur); }
const me = () => G.players[viewSeat()];
const isLocked = () => !me().opened && G.rules.opening !== 'free';

/* ---------- text hooks ---------- */
I18N.view = () => G ? viewSeat() : -1;
function rawName(i) { const p = G && G.players[i]; if (!p) return '?'; return i === viewSeat() && G.mode === 'cpu' ? tx('you') : p.name; }
const cardText = c => isJ(c) ? tx('joker') : rankText(c.r) + (S.skin === 'italian' ? ' ' + tx('suit' + c.s) : SUIT_SYM[c.s]);
I18N.fmt = (key, val, plain) => {
  const E = plain ? (x => String(x)) : esc;
  const okc = x => Number.isInteger(x) && x >= 0 && x < 108;
  if (key === 'who') return Number.isInteger(val) ? E(rawName(val)) : E(val == null ? '?' : String(val).slice(0, 16));
  if (key === 'c') return okc(val) ? (plain ? cardText(C(val)) : cardLabel(C(val))) : '?';
  if (key === 'cs') return Array.isArray(val) ? val.filter(okc).slice(0, 20).map(x => plain ? cardText(C(x)) : cardLabel(C(x))).join(' ') : '';
  if (typeof val === 'number') return String(Math.round(val));
  return E(val == null ? '' : val);
};

/* ---------- cards ---------- */
const IT_RANK = { 11: 'F', 12: 'C', 13: 'R' };
const rankText = r => S.skin === 'italian' && IT_RANK[r] ? IT_RANK[r] : RL(r);
const suitClass = s => S.skin === 'italian' ? 'it s' + s : (s === 1 || s === 2 ? 'red' : 'blk');
function suitIcon(s, cls) {
  if (S.skin === 'italian') return `<svg class="${cls || 'sg'}" viewBox="0 0 24 24" aria-hidden="true"><use href="#it${s}"/></svg>`;
  return `<span class="${cls || 'sg'}">${SUIT_SYM[s]}</span>`;
}
function cardLabel(c) {
  if (isJ(c)) return `<b class="cl jk">★${esc(tx('joker'))}</b>`;
  return `<b class="cl ${suitClass(c.s)}">${rankText(c.r)}${suitIcon(c.s, 'si')}</b>`;
}
const ariaOf = c => esc(isJ(c) ? t('joker') : rankText(c.r) + ' ' + t('suit' + c.s));
function cardHTML(c, extra) {
  if (isJ(c)) return `<div class="card jk ${extra || ''}" data-id="${c.id}" role="button" tabindex="0" aria-label="${ariaOf(c)}"><div class="tl">★</div><div class="ct">★</div><div class="jt">JOKER</div></div>`;
  return `<div class="card ${suitClass(c.s)} ${S.skin === 'italian' ? 'skin-it' : ''} ${extra || ''}" data-id="${c.id}" role="button" tabindex="0" aria-label="${ariaOf(c)}"><div class="tl">${rankText(c.r)}${suitIcon(c.s, 'ts')}</div><div class="ct">${suitIcon(c.s, 'cs')}</div></div>`;
}
function miniHTML(c) {
  if (isJ(c)) return `<div class="mini jk"><span>★</span></div>`;
  return `<div class="mini ${suitClass(c.s)} ${S.skin === 'italian' ? 'skin-it' : ''}"><span>${rankText(c.r)}</span>${suitIcon(c.s, 'ms')}</div>`;
}
// a card on the table: smaller, tappable
function tcHTML(c, rep, cls) {
  if (isJ(c)) return `<div class="tc jk ${cls}" data-id="${c.id}" role="button" tabindex="0" aria-label="${ariaOf(c)}"><span>★</span>${rep ? `<small class="${suitClass(rep.s)}">${rankText(rep.r)}${suitIcon(rep.s, 'ms')}</small>` : ''}</div>`;
  return `<div class="tc ${suitClass(c.s)} ${S.skin === 'italian' ? 'skin-it' : ''} ${cls}" data-id="${c.id}" role="button" tabindex="0" aria-label="${ariaOf(c)}"><span>${rankText(c.r)}</span>${suitIcon(c.s, 'ms')}</div>`;
}
const backHTML = cls => `<div class="back ${cls || ''}"></div>`;
const cmpCard = (a, b) => (isJ(a) - isJ(b)) || a.r - b.r || a.s - b.s;
function sortedCards(cards, seat) {
  const h = cards.slice(), rv = r => r === 0 ? 99 : r;
  if (S.sort === 'custom') {
    const ord = ui.orders[seat] || (ui.orders[seat] = []);
    h.forEach(c => { if (ord.indexOf(c.id) < 0) ord.push(c.id); });
    h.sort((a, b) => ord.indexOf(a.id) - ord.indexOf(b.id));
  } else if (S.sort === 'suit') h.sort((a, b) => (isJ(a) - isJ(b)) || a.s - b.s || a.r - b.r);
  else h.sort((a, b) => rv(a.r) - rv(b.r) || a.s - b.s);
  return h;
}
function say(html) { ui.msg = html; const m = $('msg'); if (m) m.innerHTML = html; }
const logLine = e => t(e.k, e.p);

/* ---------- your turn draft ---------- */
const turnKey = () => [G.id, G.round, G.cur, G.turns[G.cur] || 0, G.phase].join(':');
function ensureWork() {
  if (!G || !canAct() || G.phase !== 'play') return null;   // keep the draft: a guest may get it back if the host refuses it
  const k = turnKey();
  if (!ui.work || ui.work.key !== k) {
    const h = me().hand.map(c => c.id);
    ui.work = { key: k, groups: G.table.map(ids), hand: h, mine: new Set(h) };
  }
  return ui.work;
}
const playedN = w => w.mine.size - w.hand.length;
function workChanged(w) { return playedN(w) > 0 || JSON.stringify(w.groups) !== JSON.stringify(G.table.map(ids)); }
function draftOpenPts(w) {
  return w.groups.filter(g => g.every(id => w.mine.has(id))).reduce((s, g) => s + Mach.meldPoints(g.map(C)), 0);
}

/* =========================================================
   RENDER
   ========================================================= */
function render() {
  renderHeader();
  if (!G) { ['opps', 'table', 'hand', 'actions', 'info', 'stock'].forEach(id => { $(id).innerHTML = ''; }); say(''); return; }
  const v = viewSeat(), w = ensureWork();
  const selectable = new Set(w ? w.hand.concat(...w.groups) : handVisible() ? me().hand.map(c => c.id) : []);
  [...ui.sel].forEach(id => { if (!selectable.has(id)) ui.sel.delete(id); });
  // opponents
  const n = G.players.length, seats = [];
  for (let k = v >= 0 ? 1 : 0; k < n; k++) seats.push(((v >= 0 ? v : 0) + k) % n);
  const scoring = G.rules.scoring !== 'single', showOpen = G.rules.opening !== 'free';
  $('opps').innerHTML = seats.map(i => {
    const p = G.players[i], turn = G.cur === i && !G.roundOver;
    const tag = p.kind === 'cpu' ? `<span class="lv">${esc(tx('lvl_' + p.level).charAt(0))}</span>` : (G.mode === 'online' && ui.away.has(i) ? `<span class="lv away">${esc(tx('away'))}</span>` : '');
    return `<div class="opp ${turn ? 'turn' : ''}" data-seat="${i}"><b>${esc(p.name)} ${tag}</b><span class="st">${esc(tx(p.hand.length === 1 ? 'n_card' : 'n_cards', { n: p.hand.length }))}</span>${showOpen ? ` · ${p.opened ? `<span class="ok">✓</span>` : `<span class="st">–</span>`}` : ''}${scoring ? `<br><span class="st">${esc(tx('n_pts', { n: p.score }))}</span>` : ''}</div>`;
  }).join('');
  renderTable(w);
  $('stock').innerHTML = G.stock.length ? backHTML() + `<span class="cnt">${G.stock.length}</span>` : `<div class="slot"></div><span class="cnt">0</span>`;
  $('stock').classList.toggle('glow', canAct() && G.phase === 'draw');
  $('stock').setAttribute('aria-label', G.stock.length ? t('b_draw') : t('deck_empty'));
  $('msg').innerHTML = ui.msg;
  // info line
  const info = $('info');
  info.classList.toggle('turn', canAct());
  if (v < 0) info.innerHTML = `<span>${esc(tx('watching'))}</span>`;
  else if (!handVisible()) info.innerHTML = `<span>${esc(tx('hidden_hand', { who: G.players[v].name }))}</span>`;
  else {
    const p = me(), who = G.mode === 'hotseat' || G.mode === 'online' ? `<b>${esc(p.name)}</b> · ` : '';
    let st = '';
    if (!p.opened && G.rules.opening === '36') st = esc(tx(w ? 'first_36_n' : 'first_36', { pts: w ? draftOpenPts(w) : 0 }));
    else if (!p.opened && G.rules.opening === 'own') st = esc(tx('first_own'));
    else if (w && playedN(w)) st = `<b>${esc(tx('work_n', { n: playedN(w) }))}</b>`;
    else if (showOpen) st = `<b>${esc(tx('played_ok'))}</b>`;
    const sel = ui.sel.size ? ` · ${esc(tx('sel_n', { n: ui.sel.size }))}` : '';
    const left = w ? w.hand.length : p.hand.length;
    info.innerHTML = `<span>${who}${st}${sel}</span><span>${esc(tx(left === 1 ? 'n_card' : 'n_cards', { n: left }))}${scoring ? ` · ${esc(tx('score'))} <b>${p.score}</b>` : ''}</span>`;
  }
  // hand
  if (handVisible()) {
    const cards = w ? w.hand.map(C) : me().hand;
    $('hand').innerHTML = sortedCards(cards, v).map(c => cardHTML(c, (ui.sel.has(c.id) ? 'sel ' : '') + (ui.newIds.has(c.id) ? 'new' : ''))).join('');
  } else if (v >= 0 && G.players[v]) {
    $('hand').innerHTML = `<div class="hiddenhand">${Array.from({ length: Math.min(G.players[v].hand.length, 16) }, () => backHTML('sm')).join('')}</div>`;
  } else $('hand').innerHTML = '';
  renderActions(w);
}
function renderTable(w) {
  const groups = w ? w.groups.map(g => g.map(C)) : G.table;
  const locked = w && isLocked(), hasSel = !!w && ui.sel.size > 0;
  const fresh = new Set(G.fresh || []);
  let html = groups.map((g, i) => {
    const a = Mach.valid(g);
    const list = a ? a.order.map(o => ({ c: o.c, rep: isJ(o.c) ? jokerStandsFor(a, o) : null })) : g.slice().sort(cmpCard).map(c => ({ c, rep: null }));
    const tgt = hasSel && (!locked || g.every(c => w.mine.has(c.id)));
    const cards = list.map(x => tcHTML(x.c, x.rep, [ui.sel.has(x.c.id) && 'sel', w && w.mine.has(x.c.id) && 'mine', !w && fresh.has(x.c.id) && 'fresh'].filter(Boolean).join(' '))).join('');
    return `<div class="grp ${a ? '' : 'bad'} ${tgt ? 'tgt' : ''}" data-g="${i}" ${tgt ? 'role="button" tabindex="0"' : ''} aria-label="${esc(a ? '' : tx('grp_bad'))}">${cards}${tgt ? '<span class="gadd" aria-hidden="true">+</span>' : ''}</div>`;
  }).join('');
  if (hasSel) html += `<button class="grp newg" data-g="new">+ ${esc(tx('new_group'))}</button>`;
  $('table').innerHTML = html || `<div class="empty">${esc(tx(canAct() && !ui.toldHow ? 'how_short' : 'table_empty'))}</div>`;
}
function renderHeader() {
  $('rd').textContent = G ? t('round_n', { n: G.round }) + (G.mode === 'online' ? ' · ' + Net.short(G.code) : '') : '';
  $('bSound').innerHTML = S.sound ? ICON.sound : ICON.mute;
  $('bSound').setAttribute('aria-label', t(S.sound ? 'sound_on' : 'sound_off'));
  ['bLog', 'bSet', 'bRules', 'bMenu'].forEach(id => $(id).setAttribute('aria-label', t({ bLog: 'log', bSet: 'settings', bRules: 'rules', bMenu: 'menu' }[id])));
}
function renderActions(w) {
  const a = $('actions');
  if (G.roundOver) { a.innerHTML = `<button class="btn go" data-a="results">${esc(tx('results'))}</button>`; return; }
  const sortBtn = `<button class="btn alt sm" data-a="sort">${esc(tx('sort_' + S.sort))}</button>`;
  if (!canAct()) {
    const cur = G.players[G.cur];
    let html;
    if (G.mode === 'hotseat' && cur.kind === 'human' && !ui.busy) html = `<button class="btn go" data-a="handoff">${esc(tx('show_cards_of', { who: cur.name }))}</button>`;
    else if (ui.pending) html = `<div class="wait">${esc(tx('wait_host'))}</div>`;
    else {
      html = `<div class="wait">${esc(tx('wait_playing', { who: cur.name }))}</div>`;
      if (G.mode === 'online' && Net.role === 'host' && cur.kind === 'remote' && ui.away.has(G.cur)) html += `<button class="btn alt" data-a="replace">${esc(tx('let_cpu', { who: cur.name }))}</button>`;
    }
    a.innerHTML = html + (handVisible() ? sortBtn : '');
    return;
  }
  const b = [];
  if (G.phase === 'draw') b.push(`<button class="btn go" data-a="draw">${esc(tx('b_draw'))}</button>`);
  else {
    const n = playedN(w);
    b.push(`<button class="btn go" data-a="done" ${n ? '' : 'disabled'}>${esc(tx('b_done'))}</button>`);
    if (G.rules.turn === 'draw') b.push(`<button class="btn" data-a="pass" ${n ? 'disabled' : ''}>${esc(tx('b_end'))}</button>`);
    else if (!G.stock.length && G.rules.deckout === 'pass') b.push(`<button class="btn" data-a="pass">${esc(tx('b_pass'))}</button>`);
    else b.push(`<button class="btn" data-a="draw">${esc(tx('b_draw'))}</button>`);
    b.push(`<button class="btn alt" data-a="reset" ${workChanged(w) ? '' : 'disabled'}>${esc(tx('b_reset'))}</button>`);
    if (ui.sel.size) b.push(`<button class="btn alt" data-a="tohand">${esc(tx('b_tohand'))}</button>`);
    b.push(`<button class="btn alt" data-a="hint">${esc(tx('b_hint'))}</button>`);
  }
  a.innerHTML = b.join('') + sortBtn;
}

/* =========================================================
   ANIMATION + SOUND for game events
   ========================================================= */
const rectOf = el => el ? el.getBoundingClientRect() : null;
function seatRect(seat) {
  if (seat === viewSeat() && handVisible()) { const cards = $('hand').querySelectorAll('.card'); return rectOf(cards[cards.length - 1] || $('hand')); }
  return rectOf(document.querySelector(`#opps [data-seat="${seat}"]`)) || rectOf($('hand'));
}
function fly(html, from, to, delay, scale) {
  return new Promise(res => {
    if (!from || !to || document.hidden) return res();
    const el = document.createElement('div');
    el.className = 'fly'; el.innerHTML = html;
    document.body.appendChild(el);
    const w = el.offsetWidth || 48, h = el.offsetHeight || 70;
    const x0 = from.left + from.width / 2 - w / 2, y0 = from.top + from.height / 2 - h / 2;
    const x1 = to.left + to.width / 2 - w / 2, y1 = to.top + to.height / 2 - h / 2;
    el.style.left = x0 + 'px'; el.style.top = y0 + 'px';
    let done = false; const fin = () => { if (!done) { done = true; el.remove(); res(); } };
    try {
      const an = el.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(${scale || 1})`, opacity: 0.95 }], { duration: 340, delay: delay || 0, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'forwards' });
      an.onfinish = fin; an.oncancel = fin;
    } catch (e) { fin(); }
    setTimeout(fin, (delay || 0) + 900);
  });
}
async function processEvents() {
  if (!G) return;
  const evs = G.ev.filter(e => e.n > ui.evSeen);
  ui.evSeen = G.evN;
  if (!evs.length) return;
  const v = viewSeat(), anim = S.anim && !reduceMotion;
  const stockR = rectOf($('stock')), tableR = rectOf($('table'));
  const tableTarget = tableR ? { left: tableR.left + tableR.width / 2 - 20, top: tableR.top + tableR.height / 2 - 20, width: 40, height: 40 } : null;
  for (const e of evs) {
    switch (e.t) {
      case 'deal':
        Sfx.play('shuffle');
        if (anim) { const ps = []; G.players.forEach((p, i) => { for (let k = 0; k < 2; k++) ps.push(fly(backHTML(), stockR, seatRect(i), (i * 2 + k) * 45, 0.7)); }); await Promise.all(ps); }
        break;
      case 'draw':
        Sfx.play('draw');
        if (e.p === v && Number.isInteger(e.c)) ui.newIds.add(e.c);
        if (anim) await fly(backHTML(), stockR, seatRect(e.p), 0, e.p === v ? 1 : 0.6);
        break;
      case 'play':
        Sfx.play(e.re ? 'open' : 'meld');
        if (anim && e.p !== v) await Promise.all((e.cs || []).slice(0, 12).filter(id => Number.isInteger(id) && id >= 0 && id < 108).map((id, k) => fly(cardHTML(C(id)), seatRect(e.p), tableTarget, k * 45, 0.6)));
        break;
      case 'pass': Sfx.play('tick'); break;
      case 'end':
        if (v >= 0 && G.mode !== 'hotseat') Sfx.play(e.w === v ? 'win' : 'lose'); else Sfx.play('win');
        break;
    }
  }
}
async function afterMutation(extra) {
  await processEvents();
  render();
  if (G && G.mode === 'online' && Net.role === 'host') Net.broadcast(Mach.encode(G, extra));
}

/* =========================================================
   FLOW
   ========================================================= */
let pumping = false;
async function pump() {
  if (pumping || !G) return;
  pumping = true;
  try {
    while (G && !G.roundOver && isAuthority() && G.players[G.cur].kind === 'cpu') {
      const g = G;
      await runAI();
      if (G !== g) return;
    }
    if (!G) return;
    if (G.roundOver) onRoundEnd(); else onTurnStart();
  } finally { pumping = false; }
}
async function runAI() {
  const g = G, pi = G.cur, startLog = G.logN;
  ui.busy = true; render();
  const fast = !S.anim || reduceMotion;
  await sleep(fast ? 200 : 650); if (G !== g) return;
  if (G.phase === 'draw') { Mach.act(G, pi, { type: 'draw' }); await afterMutation(); await sleep(fast ? 150 : 400); if (G !== g) return; }
  if (!G.roundOver && G.cur === pi) {
    let r = Mach.act(G, pi, Mach.botAction(G, pi));
    if (!r.ok) r = Mach.act(G, pi, { type: Mach.canPass(G) ? 'pass' : 'draw' });
    await afterMutation(); if (G !== g) return;
  }
  say(G.log.filter(e => e.n > startLog && e.k !== 'log_round').map(logLine).join(' · '));
  ui.busy = false;
  if (isAuthority()) saveGame();
  render();
}
function onTurnStart() {
  if (!G || G.roundOver) return;
  const cur = G.players[G.cur];
  if (G.mode === 'hotseat' && cur.kind === 'human' && (ui.view !== G.cur || !ui.revealed)) { ui.revealed = false; render(); showHandoff(); return; }
  const tk = G.id + ':' + G.round + ':' + G.cur + ':' + (G.turns[G.cur] || 0);
  if (canAct() && ui.turnKey !== tk) {
    ui.turnKey = tk;
    Sfx.play('turn');
    let yt = `<em>${esc(tx('your_turn'))}</em>`;
    if (!ui.toldHow) yt += ' ' + esc(tx('how_short'));
    say(ui.msg && ui.msg.length < 400 && !ui.msg.includes(tx('your_turn')) ? ui.msg + '<br>' + yt : yt);
  }
  if (isAuthority()) saveGame();
  render();
}
async function doLocal(a) {
  if (!G || ui.busy) return;
  Sfx.unlock();
  if (isClient()) {
    if (ui.pending) return;
    ui.pending = true; render();
    const ok = await Net.send(a);
    clearTimeout(ui.pendTimer);
    if (!ok) { ui.pending = false; say(esc(tx('err_net'))); render(); return; }
    ui.pendTimer = setTimeout(() => { if (ui.pending) { ui.pending = false; Net.hello(); say(esc(tx('err_slow'))); render(); } }, 7000);
    return;
  }
  const seat = G.cur, res = Mach.act(G, seat, a);
  if (!res.ok) { Sfx.play('error'); say(t(res.k, Object.assign({ who: seat }, res.p))); render(); return; }
  ui.newIds = new Set(); ui.sel.clear(); ui.work = null;
  if (a.type === 'play') ui.toldHow = true;
  ui.busy = true;
  await afterMutation();
  ui.busy = false;
  if (res.k) say(t(res.k, Object.assign({ who: seat }, res.p)));
  if (res.next || res.end) {
    if (G.mode === 'hotseat') ui.revealed = false;
    render(); pump();
  } else render();
}
function onRoundEnd() {
  if (!G || !G.result) return;
  recordStats();
  if (isAuthority()) saveGame();
  render();
  showRoundEnd();
}
function nextRoundGo() {
  if (!G || !isAuthority() || G.over) return;
  hideSheet();
  Mach.nextRound(G);
  ui.newIds = new Set(); ui.orders = {}; ui.sel.clear(); ui.revealed = false; ui.work = null; say('');
  afterMutation().then(pump);
}
function rematch() {
  if (!G || !isAuthority()) return;
  const players = G.players.map(p => ({ name: p.name, kind: p.kind, level: p.level, cid: p.cid }));
  launch(Mach.newGame({ mode: G.mode, players, rules: G.rules, code: G.code }));
}

/* ---------- starting games ---------- */
function launch(g) {
  G = g; ui.sel.clear(); ui.orders = {}; ui.evSeen = 0; ui.revealed = false; ui.newIds = new Set(); ui.turnKey = null; ui.home = false; ui.work = null;
  ui.view = G.players.findIndex(p => p.kind === 'human'); if (ui.view < 0) ui.view = 0;
  Mach.dealRound(G);
  hideSheet(); say(''); render();
  afterMutation().then(pump);
}
function startCpu() {
  const players = [{ name: S.name || t('you'), kind: 'human' }].concat(CPU_NAMES.slice(0, S.nOpp).map(name => ({ name, kind: 'cpu', level: S.level })));
  launch(Mach.newGame({ mode: 'cpu', players, rules: S.rules }));
}
function startHotseat() {
  const humans = Array.from({ length: S.hsN }, (_, i) => ({ name: (S.hsNames[i] || '').trim().slice(0, 16) || t('player_n', { n: i + 1 }), kind: 'human' }));
  const cpus = CPU_NAMES.slice(0, Math.min(S.hsCpu, MAXP - S.hsN)).map(name => ({ name, kind: 'cpu', level: S.level }));
  launch(Mach.newGame({ mode: 'hotseat', players: humans.concat(cpus), rules: S.rules }));
}

/* ---------- saving ---------- */
function saveGame() {
  if (!G || !isAuthority()) return;
  if (G.over && G.roundOver) { Store.set('msave', null); ui.saved = null; return; }
  const meta = { g: Mach.serialize(G), at: Date.now(), mode: G.mode, round: G.round, names: G.players.map(p => p.name).join(', ') };
  ui.saved = meta; Store.set('msave', meta);
}
async function resumeSaved() {
  const s = ui.saved || await Store.get('msave');
  const g = s && Mach.deserialize(s.g);
  if (!g) { ui.saved = null; Store.set('msave', null); showHome(); return; }
  if (g.mode === 'online') {
    if (!Net.available()) { toastSheet(t('online_unavail')); return; }
    try { await Net.enter(g.code, 'host', S.name || t('host')); } catch (e) { toastSheet(t('online_fail')); return; }
    const hs = g.players.findIndex(p => p.kind === 'human'); if (hs >= 0) g.players[hs].cid = Net.cid;
    ui.mySeat = hs;
  }
  G = g; ui.evSeen = G.evN; ui.sel.clear(); ui.orders = {}; ui.revealed = false; ui.turnKey = null; ui.home = false; ui.newIds = new Set(); ui.work = null;
  ui.view = G.mode === 'hotseat' ? -1 : G.players.findIndex(p => p.kind === 'human');
  if (ui.view < 0 && G.mode !== 'hotseat') ui.view = 0;
  hideSheet(); say(esc(tx('resumed'))); render();
  if (G.mode === 'online') Net.broadcast(Mach.encode(G));
  if (G.roundOver) { render(); showRoundEnd(); } else pump();
}

/* ---------- stats ---------- */
function blankStats() { return { games: 0, wins: 0, rounds: 0, roundsWon: 0, best: 0, lv: { easy: [0, 0], normal: [0, 0], hard: [0, 0] }, online: [0, 0], lastKey: '' }; }
function saveStats() { if (ST) Store.set('mstats', ST); }
function recordStats() {
  const v = viewSeat();
  if (!ST || !G || !G.result || G.mode === 'hotseat' || v < 0) return;
  const key = G.id + ':' + G.round;
  if (ST.lastKey === key) return;
  ST.lastKey = key;
  const r = G.result;
  ST.rounds++;
  if (r.w === v) ST.roundsWon++;
  if ((G.best || [])[v] > (ST.best || 0)) ST.best = G.best[v];
  if (r.over) {
    ST.games++; const won = r.champ === v; if (won) ST.wins++;
    if (G.mode === 'cpu') { const lv = (G.players.find(p => p.kind === 'cpu') || {}).level || 'normal'; ST.lv[lv] = ST.lv[lv] || [0, 0]; ST.lv[lv][0]++; if (won) ST.lv[lv][1]++; }
    if (G.mode === 'online') { ST.online[0]++; if (won) ST.online[1]++; }
  }
  saveStats();
}

/* =========================================================
   SHEETS (overlays)
   ========================================================= */
function sheet(html, kind) { ui.sheet = kind || 'x'; $('sheet').innerHTML = html; $('ov').hidden = false; const f = $('sheet').querySelector('[autofocus]'); if (f) f.focus(); }
function hideSheet() { ui.sheet = null; $('ov').hidden = true; $('sheet').innerHTML = ''; }
function toastSheet(text) { sheet(`<p>${esc(text)}</p><div class="row"><button class="btn" data-a="home">${esc(tx('ok'))}</button></div>`); }
const seg = (name, val, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button class="${String(v) === String(val) ? 'on' : ''}" data-set="${name}" data-v="${esc(v)}" role="radio" aria-checked="${String(v) === String(val)}">${esc(l)}</button>`).join('')}</div>`;
const tog = (name, val, label, note) => `<label class="tog"><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span><input type="checkbox" data-tog="${name}" ${val ? 'checked' : ''}><i></i></label>`;
const back = to => `<button class="btn alt" data-a="${to || 'home'}">${esc(tx('back'))}</button>`;
// The rule options (presets plus every variant), shared by all setup screens.
function rulesBlock() {
  const r = S.rules, pre = Mach.presetOf(r);
  const presets = ['classic', 'bga', 'matti', 't36'].concat(pre === 'custom' ? ['custom'] : []);
  const row = (label, html) => `<div class="rrow"><span>${esc(tx(label))}</span>${html}</div>`;
  const lim = Mach.LIMITS[r.scoring];
  return `<h3>${esc(tx('rules_set'))}</h3>${seg('preset', pre, presets.map(k => [k, t('pr_' + k)]))}
  <p class="note">${esc(tx('pr_' + pre + '_d'))}</p>
  <details class="more" ${S.showRules ? 'open' : ''}><summary>${esc(tx('more_rules'))}</summary>
  ${row('r_deal', seg('r.deal', r.deal, [[12, '12'], [13, '13'], [15, '15']]))}
  ${row('r_jokers', seg('r.jokers', r.jokers, [[0, t('r_none')], [2, '2'], [4, '4']]))}
  ${row('r_opening', seg('r.opening', r.opening, [['free', t('op_free')], ['own', t('op_own')], ['36', t('op_36')]]))}
  ${row('r_turn', seg('r.turn', r.turn, [['either', t('turn_either')], ['draw', t('turn_draw')]]))}
  ${row('r_scoring', seg('r.scoring', r.scoring, [['single', t('sc_single')], ['cards', t('sc_cards')], ['values', t('sc_values')]]))}
  ${r.scoring !== 'single' ? row('r_limit', seg('r.limit', r.limit, lim.map(x => [x, String(x)]))) : ''}
  ${row('r_deckout', seg('r.deckout', r.deckout, [['pass', t('do_pass')], ['end', t('do_end')]]))}
  </details>`;
}
function gameSwitch() {
  return `<a class="hublink" href="./">← Board Games with Tessa</a>
  <nav class="gswitch" aria-label="Game"><a href="scala40.html">Scala 40</a><a class="on" aria-current="page">Machiavelli</a></nav>`;
}
function showHome() {
  ui.home = true;
  const live = G && !(G.over && G.roundOver);
  const saved = ui.saved && (!G || (G.over && G.roundOver)) ? ui.saved : null;
  const fan = [C(13 + 6), C(13 + 7), C(13 + 8), C(52 + 39 + 8), C(26 + 8)];
  sheet(`${gameSwitch()}<div class="brand"><div class="fan">${fan.map(c => cardHTML(c)).join('')}</div><h2>Machiavelli</h2><p class="sub">${esc(tx('tagline'))}</p></div>
  ${live ? `<button class="btn big go" data-a="close">${esc(tx('back_to_game'))}</button>` : ''}
  ${saved ? `<button class="btn big go" data-a="resume">${esc(tx('continue_game', { n: saved.round }))}<small>${esc(saved.names || '')}</small></button>` : ''}
  <div class="modes">
    <button class="mode" data-a="cpu"><b>${esc(tx('m_cpu'))}</b><span>${esc(tx('m_cpu_d'))}</span></button>
    <button class="mode" data-a="hotseat"><b>${esc(tx('m_hot'))}</b><span>${esc(tx('m_hot_d'))}</span></button>
    <button class="mode wide" data-a="online"><b>${esc(tx('m_online'))}</b><span>${esc(tx('m_online_d'))}</span></button>
  </div>
  <div class="row">${['stats', 'settings', 'rules'].map(k => `<button class="btn alt" data-a="${k}">${esc(tx(k))}</button>`).join('')}</div>`, 'home');
}
function showCpuSetup() {
  sheet(`<h2>${esc(tx('m_cpu'))}</h2>
  <h3>${esc(tx('opponents'))}</h3>${seg('nOpp', S.nOpp, [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}
  <h3>${esc(tx('difficulty'))}</h3>${seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)]))}
  <p class="note">${esc(tx('lvl_note_' + S.level))}</p>
  ${rulesBlock()}
  <div class="row">${back()}<button class="btn go" data-a="startcpu">${esc(tx('deal'))}</button></div>`, 'cpu');
}
function showHotseatSetup() {
  const inputs = Array.from({ length: S.hsN }, (_, i) => `<input class="inp" data-name="${i}" maxlength="16" placeholder="${esc(tx('player_n', { n: i + 1 }))}" value="${esc(S.hsNames[i] || '')}" aria-label="${esc(tx('player_n', { n: i + 1 }))}">`).join('');
  const maxCpu = MAXP - S.hsN; if (S.hsCpu > maxCpu) S.hsCpu = maxCpu;
  sheet(`<h2>${esc(tx('m_hot'))}</h2><p class="note">${esc(tx('hot_note'))}</p>
  <h3>${esc(tx('people'))}</h3>${seg('hsN', S.hsN, [[2, '2'], [3, '3'], [4, '4'], [5, '5']])}<div class="names">${inputs}</div>
  <h3>${esc(tx('cpu_players'))}</h3>${seg('hsCpu', S.hsCpu, Array.from({ length: maxCpu + 1 }, (_, i) => [i, String(i)]))}
  ${S.hsCpu ? `<h3>${esc(tx('difficulty'))}</h3>${seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)]))}` : ''}
  ${rulesBlock()}
  <div class="row">${back()}<button class="btn go" data-a="starthot">${esc(tx('deal'))}</button></div>`, 'hotseat');
}
function showHandoff() {
  const p = G.players[G.cur];
  sheet(`<div class="handoff"><div class="fan small">${backHTML()}${backHTML()}${backHTML()}</div><h2>${esc(tx('pass_to', { who: p.name }))}</h2><p>${esc(tx('look_away'))}</p>
  <button class="btn big go" data-a="reveal" autofocus>${esc(tx('im_ready', { who: p.name }))}</button></div>`, 'handoff');
}
function showRoundEnd() {
  const r = G.result; if (!r) return;
  const v = viewSeat(), single = G.rules.scoring === 'single', mine = i => i === v && G.mode !== 'hotseat';
  const okId = i => Number.isInteger(i) && i >= 0 && i < 108;
  const rows = (r.rows || []).map(x => {
    const p = G.players[x.i]; if (!p) return '';
    const left = (x.left || []).filter(okId);
    return `<tr><td>${esc(p.name)}${x.i === r.w ? ` <span class="cup">${esc(tx(r.out ? 'badge_out' : 'badge_few'))}</span>` : ''}<div class="left">${left.map(i => miniHTML(C(i))).join('')}</div></td><td class="n">${left.length}</td>${single ? '' : `<td class="n">+${x.pen | 0}</td><td class="n"><b>${x.total | 0}</b></td>`}</tr>`;
  }).join('');
  let title;
  if (r.over && !single) title = mine(r.champ) ? t('you_win_game') : t('wins_game', { who: G.players[r.champ].name });
  else if (r.out) title = mine(r.w) ? t('you_out') : t('went_out', { who: G.players[r.w].name });
  else title = mine(r.w) ? t('fewest_you') : t('fewest', { who: G.players[r.w].name });
  const btn = isAuthority()
    ? (r.over ? `<button class="btn alt" data-a="home">${esc(tx('menu'))}</button><button class="btn go" data-a="again">${esc(tx('play_again'))}</button>` : `<button class="btn go" data-a="next">${esc(tx('next_round'))}</button>`)
    : `<div class="wait dark">${esc(r.over ? t('game_over') : t('wait_next'))}</div><button class="btn alt" data-a="leave">${esc(tx('leave'))}</button>`;
  sheet(`<h2>${esc(title)}</h2><table class="res"><tr><th>${esc(tx('player'))}</th><th class="n">${esc(tx('cards_left'))}</th>${single ? '' : `<th class="n">${esc(tx('round'))}</th><th class="n">${esc(tx('total'))}</th>`}</tr>${rows}</table>
  <p class="note">${esc(single ? tx('single_note') : tx('limit_note_m', { n: G.rules.limit }))}</p><div class="row">${btn}</div>`, 'round');
}
function showChoice(q, opts) {
  ui.choice = opts.map(o => o[1]);
  sheet(`<p class="q">${esc(q)}</p><div class="row">${opts.map((o, i) => `<button class="btn go" data-c="${i}">${esc(o[0])}</button>`).join('')}<button class="btn alt" data-a="close">${esc(tx('cancel'))}</button></div>`, 'choice');
}
function showSettings() {
  const sample = [C(0), C(13 + 11), C(26 + 6), C(39 + 12)];
  sheet(`<h2>${esc(tx('settings'))}</h2>
  <h3>${esc(tx('language'))}</h3>${seg('lang', S.lang, [['en', 'English'], ['it', 'Italiano']])}
  <h3>${esc(tx('card_style'))}</h3>${seg('skin', S.skin, [['french', t('skin_french')], ['italian', t('skin_italian')]])}
  <div class="fan preview">${sample.map(c => cardHTML(c)).join('')}</div>
  <h3>${esc(tx('your_name'))}</h3><input class="inp" data-set-name maxlength="16" value="${esc(S.name)}" placeholder="${esc(tx('you'))}" aria-label="${esc(tx('your_name'))}">
  <div class="togs">${tog('sound', S.sound, t('sound'))}${tog('anim', S.anim, t('animations'), reduceMotion ? t('reduced_motion') : '')}</div>
  <div class="row">${G && !ui.home ? `<button class="btn go" data-a="close">${esc(tx('done'))}</button>` : back()}</div>`, 'settings');
}
function showRules() { sheet(t('rules_html') + `<div class="row">${G && !ui.home ? `<button class="btn go" data-a="close">${esc(tx('got_it'))}</button>` : back()}</div>`, 'rules'); }
function showLog() {
  if (!G) return;
  let last = -1, html = '';
  G.log.forEach(e => {
    if (e.r !== last) { last = e.r; html += `<li class="rh">${esc(tx('round_n', { n: e.r }))}</li>`; }
    if (e.k !== 'log_round') html += `<li>${logLine(e)}</li>`;
  });
  sheet(`<h2>${esc(tx('log'))}</h2><ol class="log" id="logList">${html || `<li>${esc(tx('log_empty'))}</li>`}</ol><div class="row"><button class="btn go" data-a="close">${esc(tx('close'))}</button></div>`, 'log');
  const l = $('logList'); if (l) l.scrollTop = l.scrollHeight;
}
function showStats() {
  const s = ST || blankStats();
  const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—';
  const cell = (k, v) => `<div class="stat"><b>${esc(v)}</b><span>${esc(tx(k))}</span></div>`;
  const lv = LEVELS.map(l => { const x = s.lv[l] || [0, 0]; return `<tr><td>${esc(tx('lvl_' + l))}</td><td class="n">${x[0]}</td><td class="n">${x[1]}</td><td class="n">${pct(x[1], x[0])}</td></tr>`; }).join('');
  sheet(`<h2>${esc(tx('stats'))} · Machiavelli</h2>
  <div class="stats">${cell('st_games', s.games)}${cell('st_wins', pct(s.wins, s.games))}${cell('st_rounds', s.rounds)}${cell('st_won', pct(s.roundsWon, s.rounds))}${cell('st_best', s.best || '—')}</div>
  <table class="res"><tr><th>${esc(tx('difficulty'))}</th><th class="n">${esc(tx('st_games'))}</th><th class="n">${esc(tx('st_won'))}</th><th class="n">%</th></tr>${lv}<tr><td>${esc(tx('m_online'))}</td><td class="n">${s.online[0]}</td><td class="n">${s.online[1]}</td><td class="n">${pct(s.online[1], s.online[0])}</td></tr></table>
  <p class="note">${esc(tx(Store.db ? 'stats_synced' : 'stats_local'))}</p>
  <div class="row">${back()}<button class="btn alt" data-a="resetstats">${esc(ui.confirmReset ? t('sure') : t('reset'))}</button></div>`, 'stats');
}

/* ---------- online sheets ---------- */
function showOnline() {
  if (!Net.available()) {
    sheet(`<h2>${esc(tx('m_online'))}</h2><p>${esc(tx('online_unavail'))}</p><p class="note">${esc(tx('online_howto'))}</p><div class="row">${back()}</div>`, 'online');
    return;
  }
  if (Net.nr && !(G && G.mode === 'online')) return showLobby();
  let last = ''; try { last = sessionStorage.getItem(CODE_KEY) || ''; } catch (e) {}
  sheet(`<h2>${esc(tx('m_online'))}</h2><p class="note">${esc(tx('online_howto'))}</p>
  <h3>${esc(tx('your_name'))}</h3><input class="inp" data-set-name maxlength="16" value="${esc(S.name)}" placeholder="${esc(tx('you'))}" aria-label="${esc(tx('your_name'))}">
  <div class="row"><button class="btn go" data-a="host">${esc(tx('create_game'))}</button></div>
  <h3>${esc(tx('join_game'))}</h3><div class="row"><input class="inp" id="codeIn" maxlength="24" placeholder="abcde" value="${esc(Net.short(last))}" aria-label="${esc(tx('game_code'))}" autocapitalize="off" autocomplete="off"><button class="btn" data-a="join">${esc(tx('join'))}</button></div>
  <p class="note">${esc(tx('privacy_note'))}</p>
  <div class="row">${back()}</div>`, 'online');
}
function showLobby() {
  const lob = Net.lobby(), host = Net.role === 'host';
  const humans = lob.slice(0, MAXP), maxCpu = MAXP - humans.length;
  if (S.onCpu > maxCpu) S.onCpu = Math.max(0, maxCpu);
  const list = humans.map(p => `<li><span>${esc(p.name)}${p.me ? ' (' + esc(tx('you')) + ')' : ''}</span>${p.host ? `<b>${esc(tx('host'))}</b>` : ''}</li>`).join('') + (lob.length > MAXP ? `<li class="note">${esc(tx('room_full'))}</li>` : '');
  sheet(`<h2>${esc(tx(host ? 'your_game' : 'joined_game'))}</h2>
  <div class="code"><span>${esc(tx('game_code'))} · Machiavelli</span><b>${esc(Net.short(Net.code))}</b><button class="btn alt sm" data-a="copycode">${esc(tx('copy'))}</button></div>
  ${host ? `<div class="invite"><input class="inp" id="inviteLink" readonly value="${esc(Net.inviteLink())}" aria-label="${esc(tx('invite_link'))}"><div class="row"><button class="btn go" data-a="copylink">${esc(tx('copy_link'))}</button>${navigator.share ? `<button class="btn alt" data-a="sharelink">${esc(tx('share'))}</button>` : ''}</div></div>` : ''}
  <p class="note">${esc(tx(host ? 'share_code' : 'wait_start'))}</p>
  <h3>${esc(tx('players_here'))}</h3><ul class="lobby">${list || `<li>${esc(tx('connecting'))}</li>`}</ul>
  ${host ? `<h3>${esc(tx('cpu_players'))}</h3>${seg('onCpu', S.onCpu, Array.from({ length: maxCpu + 1 }, (_, i) => [i, String(i)]))}
  ${S.onCpu ? seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)])) : ''}
  ${rulesBlock()}` : ''}
  <div class="row"><button class="btn alt" data-a="leave">${esc(tx('leave'))}</button>${host ? `<button class="btn go" data-a="hoststart" ${humans.length + S.onCpu >= 2 ? '' : 'disabled'}>${esc(tx('start_game'))}</button>` : ''}</div>`, 'lobby');
}
async function hostGame() {
  sheet(`<p>${esc(tx('connecting'))}</p>`, 'connecting');
  try { await Net.enter(Net.newCode(), 'host', S.name || t('host')); } catch (e) { toastSheet(t('online_fail')); return; }
  try { sessionStorage.setItem(CODE_KEY, Net.code); } catch (e) {}
  showLobby();
}
async function joinGame(given) {
  if (ui.joining) return;
  const code = Net.cleanCode(given || ($('codeIn') || {}).value);
  if (!code) { Sfx.play('error'); const i = $('codeIn'); if (i) { i.classList.add('bad'); i.focus(); } return; }
  ui.joining = true; sheet(`<p>${esc(tx('connecting'))}</p>`, 'connecting');
  try { await Net.enter(code, 'client', S.name || t('guest')); }
  catch (e) { toastSheet(t(e && e.type === 'peer-unavailable' ? 'no_such_game' : 'online_fail')); return; }
  finally { ui.joining = false; }
  try { sessionStorage.setItem(CODE_KEY, code); } catch (e) {}
  setJoinHash(code);
  if (G && G.mode === 'online') hideSheet(); else showLobby();
}
function setJoinHash(code) { try { history.replaceState(null, '', code ? '#join=' + Net.short(code) : location.pathname + location.search); } catch (e) {} }
function showJoinInvite(code) {
  if (!Net.available()) return showOnline();
  sheet(`<h2>${esc(tx('invited'))}</h2><p class="note">${esc(tx('invited_d', { code: Net.short(code) }))} · Machiavelli</p>
  <h3>${esc(tx('your_name'))}</h3><input class="inp" data-set-name maxlength="16" value="${esc(S.name)}" placeholder="${esc(tx('you'))}" aria-label="${esc(tx('your_name'))}" autofocus>
  <input type="hidden" id="codeIn" value="${esc(code)}">
  <div class="row"><button class="btn alt" data-a="home">${esc(tx('back'))}</button><button class="btn go" data-a="join">${esc(tx('join'))}</button></div>`, 'online');
}
function hostStart() {
  const lob = Net.lobby().slice(0, MAXP);
  const players = [{ name: S.name || t('host'), kind: 'human', cid: Net.cid }]
    .concat(lob.filter(p => !p.me).slice(0, MAXP - 1).map(p => ({ name: p.name, kind: 'remote', cid: p.cid })));
  CPU_NAMES.slice(0, Math.min(S.onCpu, MAXP - players.length)).forEach(name => players.push({ name, kind: 'cpu', level: S.level }));
  if (players.length < 2) return;
  ui.mySeat = 0; ui.away = new Set();
  launch(Mach.newGame({ mode: 'online', players, rules: S.rules, code: Net.code }));
}
async function leaveOnline() {
  await Net.leave(); setJoinHash(null);
  if (G && G.mode === 'online') { if (isAuthority()) saveGame(); G = null; }
  render(); showHome();
}

/* ---------- online: host side ---------- */
let netQ = Promise.resolve();
const okInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
function sanitizeAction(a) {
  if (!a || typeof a !== 'object' || Mach.ACTS.indexOf(a.type) < 0) return null;
  const o = { type: a.type };
  if (a.type === 'play') {
    if (!Array.isArray(a.table) || a.table.length > 80) return null;
    o.table = [];
    for (const g of a.table) { if (!Array.isArray(g) || g.length > 20 || !g.every(x => okInt(x, 0, 107))) return null; o.table.push(g.slice()); }
  }
  return o;
}
Net.handlers.act = m => { netQ = netQ.then(() => onRemoteAct(m)).catch(() => {}); };
Net.handlers.hello = m => {
  if (!G || G.mode !== 'online' || Net.role !== 'host') { if (ui.sheet === 'lobby') showLobby(); return; }
  const cid = m.data && typeof m.data.cid === 'string' ? m.data.cid : null;
  let seat = cid ? G.players.findIndex(p => p.cid === cid) : -1;
  if (seat < 0 && cid && m.data.n) {
    const here = new Set(Net.lobby().map(p => p.cid));
    seat = G.players.findIndex(p => (p.kind === 'remote' || p.wasRemote) && !here.has(p.cid) && p.name === m.data.n);
    if (seat >= 0) { G.players[seat].cid = cid; ui.away.delete(seat); }
  }
  if (seat >= 0 && G.players[seat].kind === 'cpu' && G.players[seat].wasRemote && G.cur !== seat) { G.players[seat].kind = 'remote'; addLog(G, 'log_back', { who: seat }); }
  Net.broadcast(Mach.encode(G));
  render();
};
async function onRemoteAct(m) {
  const d = m.data;
  if (!G || G.mode !== 'online' || Net.role !== 'host' || !d || typeof d.cid !== 'string') return;
  const seat = G.players.findIndex(p => p.kind === 'remote' && p.cid === d.cid);
  const a = sanitizeAction(d.a);
  if (seat < 0 || !a) return;
  let waited = 0; while (ui.busy && waited < 8000) { await sleep(60); waited += 60; }
  const res = Mach.act(G, seat, a);
  const msg = { to: d.cid, k: res.k, p: res.p, ok: res.ok ? 1 : 0, n: Date.now() };
  if (!res.ok) { Net.broadcast(Mach.encode(G, { msg })); return; }
  ui.busy = true; await afterMutation({ msg }); ui.busy = false;
  render();
  if (res.next || res.end) pump();
}
Net.handlers.peers = ch => {
  if (ui.sheet === 'lobby') showLobby();
  if (!G || G.mode !== 'online') return;
  const here = new Set(Net.lobby().map(p => p.cid));
  if (Net.role === 'host') {
    ui.away = new Set(G.players.map((p, i) => (p.kind === 'remote' || p.wasRemote) && !here.has(p.cid) ? i : -1).filter(i => i >= 0));
    if (ch.joined && ch.joined.length) Net.broadcast(Mach.encode(G));
  } else {
    const hostHere = Net.lobby().some(p => p.host);
    if (!hostHere && !ui.hostGone) { ui.hostGone = true; say(esc(tx('host_gone'))); }
    if (hostHere && ui.hostGone) { ui.hostGone = false; say(esc(tx('host_back'))); }
  }
  render();
};
Net.handlers.error = () => { if (G && G.mode === 'online') { say(esc(tx('online_lost'))); render(); } };
setInterval(() => { if (G && G.mode === 'online' && Net.role === 'host' && !ui.busy) Net.broadcast(Mach.encode(G)); }, 6000);
setInterval(() => { if (Net.role === 'client' && (!G || G.mode !== 'online')) Net.hello(); }, 8000);

/* ---------- online: guest side ---------- */
let stateQ = Promise.resolve();
Net.handlers.state = data => { stateQ = stateQ.then(() => applyRemote(data)).catch(() => {}); };
async function applyRemote(data) {
  if (Net.role !== 'client') return;
  const prev = G && G.mode === 'online' && data && G.id === String(data.gid) ? G : null;
  const ng = Mach.decode(data, prev);
  if (!ng) return;
  ui.mySeat = ng.players.findIndex(p => p.cid === Net.cid);
  if (!prev) { G = ng; ui.evSeen = G.evN; ui.sel.clear(); ui.orders = {}; ui.home = false; ui.work = null; if (['lobby', 'online', 'round', 'connecting'].includes(ui.sheet)) hideSheet(); }
  else {
    const roundChanged = prev.round !== ng.round;
    G = ng; ui.busy = true; await processEvents(); ui.busy = false;
    if (roundChanged) { ui.orders = {}; if (ui.sheet === 'round') hideSheet(); }
  }
  const msg = data.msg;
  if (msg && msg.to === Net.cid && Number(msg.n) > ui.msgSeen) {
    ui.msgSeen = Number(msg.n); ui.pending = false; clearTimeout(ui.pendTimer);
    if (!msg.ok) Sfx.play('error'); else { ui.sel.clear(); ui.toldHow = true; }
    if (typeof msg.k === 'string' && msg.k) say(t(msg.k, Object.assign({}, msg.p && typeof msg.p === 'object' ? msg.p : {}, { who: ui.mySeat })));
  }
  if (ui.pending && G.cur !== ui.mySeat) ui.pending = false;
  render();
  if (G.roundOver) { if (ui.sheet !== 'round') { recordStats(); showRoundEnd(); } }
  else onTurnStart();
}

/* =========================================================
   INPUT
   ========================================================= */
// hand: tap to select, drag to rearrange
let drag = null;
$('hand').addEventListener('pointerdown', e => {
  const el = e.target.closest('.card'); if (!el || !handVisible()) return;
  Sfx.unlock();
  drag = { id: +el.dataset.id, el, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false };
});
window.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
    drag.on = true;
    const r = drag.el.getBoundingClientRect();
    drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top;
    drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost'); drag.ghost.classList.remove('sel');
    drag.ghost.style.width = r.width + 'px'; drag.ghost.style.height = r.height + 'px';
    document.body.appendChild(drag.ghost);
    drag.el.classList.add('dragging');
  }
  e.preventDefault();
  drag.ghost.style.left = (e.clientX - drag.dx) + 'px'; drag.ghost.style.top = (e.clientY - drag.dy) + 'px';
  const cards = [...$('hand').querySelectorAll('.card:not(.dragging)')];
  let best = null, bd = 1e9;
  cards.forEach(c => { const r = c.getBoundingClientRect(); const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); if (d < bd) { bd = d; best = { c, r }; } });
  if (best && bd < 90) {
    const after = e.clientX > best.r.left + best.r.width / 2;
    const ref = after ? best.c.nextSibling : best.c;
    if (ref !== drag.el && drag.el.nextSibling !== ref) $('hand').insertBefore(drag.el, ref);
  }
}, { passive: false });
function endPointer(e, cancel) {
  if (!drag || (e && e.pointerId !== drag.pid)) return;
  const d = drag; drag = null;
  if (d.on) {
    d.ghost.remove(); d.el.classList.remove('dragging');
    const order = [...$('hand').querySelectorAll('.card')].map(c => +c.dataset.id);
    const prev = (ui.orders[viewSeat()] || []).filter(id => order.indexOf(id) < 0);
    ui.orders[viewSeat()] = order.concat(prev); S.sort = 'custom'; saveSettings(); Sfx.play('tick'); render();
  } else if (!cancel) tapCard(d.id);
}
window.addEventListener('pointerup', e => endPointer(e, false));
window.addEventListener('pointercancel', e => endPointer(e, true));
$('hand').addEventListener('keydown', e => { const el = e.target.closest('.card'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tapCard(+el.dataset.id); } });
function tapCard(id) {
  if (!handVisible() || !G || G.roundOver) return;
  ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
  ui.newIds.delete(id);
  Sfx.play('tick'); render();
  const el = $('hand').querySelector(`.card[data-id="${id}"]`); if (el && document.activeElement && document.activeElement.closest && document.activeElement.closest('#hand')) el.focus();
}
// table: tap a card to select it, tap a group (or "New group") to move the selection there
function tapTableCard(id) {
  const w = ui.work; if (!w) return;
  if (isLocked() && !w.mine.has(id)) { Sfx.play('error'); say(esc(tx('err_locked'))); return; }
  ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
  Sfx.play('tick'); render();
}
function moveTo(gi) {
  const w = ui.work; if (!w) return;
  if (!ui.sel.size) { say(esc(tx('err_select'))); return; }
  if (gi !== 'new' && !w.groups[gi]) return;
  if (gi !== 'new' && isLocked() && !w.groups[gi].every(id => w.mine.has(id))) { Sfx.play('error'); say(esc(tx('err_open_touch'))); return; }
  const sel = [...ui.sel], set = new Set(sel);
  w.groups = w.groups.map(g => g.filter(id => !set.has(id)));
  w.hand = w.hand.filter(id => !set.has(id));
  if (gi === 'new') w.groups.push(sel); else w.groups[gi] = w.groups[gi].concat(sel);
  w.groups = w.groups.filter(g => g.length);
  ui.sel.clear(); Sfx.play('place');
  const bad = w.groups.filter(g => !Mach.valid(g.map(C))).length;
  say(bad ? '' : esc(playedN(w) ? tx('work_n', { n: playedN(w) }) + ' — ' + tx('b_done') + '?' : ''));
  render();
}
function toHand() {
  const w = ui.work; if (!w || !ui.sel.size) return;
  const sel = [...ui.sel];
  if (!sel.every(id => w.mine.has(id))) { Sfx.play('error'); say(esc(tx('err_not_yours'))); return; }
  const set = new Set(sel.filter(id => w.hand.indexOf(id) < 0));
  w.groups = w.groups.map(g => g.filter(id => !set.has(id))).filter(g => g.length);
  w.hand = w.hand.concat([...set]);
  ui.sel.clear(); Sfx.play('tick'); render();
}
function finishTurn() {
  const w = ui.work; if (!w) return;
  const bad = w.groups.find(g => !Mach.valid(g.map(C)));
  if (bad) { Sfx.play('error'); say(t('err_group', { cs: bad })); render(); return; }
  if (!playedN(w)) { Sfx.play('error'); say(esc(tx('err_noplay'))); return; }
  doLocal({ type: 'play', table: w.groups.map(g => g.slice()) });
}
function hint() {
  const w = ui.work; if (!w) return;
  const pl = Mach.plan(G, viewSeat(), 'hard');
  ui.sel.clear();
  if (!pl) { ui.work = null; ensureWork(); say(esc(tx(G.rules.turn === 'draw' || (!G.stock.length && G.rules.deckout === 'pass') ? 'hint_none_pass' : 'hint_none'))); render(); return; }
  const onTable = new Set([].concat(...pl.table));
  w.groups = pl.table.map(g => g.slice());
  w.hand = me().hand.map(c => c.id).filter(id => !onTable.has(id));
  say(esc(tx('hint_play', { n: pl.n })));
  render();
}
$('table').addEventListener('click', e => {
  if (!ui.work || !canAct()) return;
  const tc = e.target.closest('.tc'), grp = e.target.closest('[data-g]');
  if (tc) return tapTableCard(+tc.dataset.id);
  if (grp && ui.sel.size) moveTo(grp.dataset.g === 'new' ? 'new' : +grp.dataset.g);
});
$('table').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  if (!ui.work || !canAct()) return;
  const tc = e.target.closest('.tc'), grp = e.target.closest('[data-g]');
  e.preventDefault();
  if (tc) tapTableCard(+tc.dataset.id); else if (grp && ui.sel.size) moveTo(grp.dataset.g === 'new' ? 'new' : +grp.dataset.g);
});
$('stock').addEventListener('click', () => {
  if (!canAct()) return;
  if (G.phase === 'draw') return doLocal({ type: 'draw' });
  if (G.rules.turn === 'either' && G.stock.length) { ui.work = null; doLocal({ type: 'draw' }); }
});
$('msg').addEventListener('click', () => { if (G) showLog(); });
$('actions').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'draw') { ui.work = null; doLocal({ type: 'draw' }); }
  else if (a === 'pass') { ui.work = null; doLocal({ type: 'pass' }); }
  else if (a === 'done') finishTurn();
  else if (a === 'reset') { ui.work = null; ui.sel.clear(); say(''); render(); }
  else if (a === 'tohand') toHand();
  else if (a === 'hint') hint();
  else if (a === 'sort') { const order = ['suit', 'rank', 'custom']; S.sort = order[(order.indexOf(S.sort) + 1) % 3]; saveSettings(); render(); }
  else if (a === 'results') showRoundEnd();
  else if (a === 'handoff') showHandoff();
  else if (a === 'replace') { const p = G.players[G.cur]; if (p.kind === 'remote') { p.kind = 'cpu'; p.wasRemote = true; p.level = 'normal'; addLog(G, 'log_cpu_takes', { who: G.cur }); pump(); } }
});

// header
$('bMenu').addEventListener('click', () => { Sfx.unlock(); showHome(); });
$('bRules').addEventListener('click', () => { ui.home = false; showRules(); });
$('bSet').addEventListener('click', () => { ui.home = false; showSettings(); });
$('bLog').addEventListener('click', () => { if (G) showLog(); });
$('bSound').addEventListener('click', () => { S.sound = !S.sound; Sfx.on = S.sound; Sfx.unlock(); saveSettings(); renderHeader(); Sfx.play('tick'); });

// sheets
const NUM = ['nOpp', 'hsN', 'hsCpu', 'onCpu'], RNUM = ['deal', 'jokers', 'limit'];
$('sheet').addEventListener('click', async e => {
  Sfx.unlock();
  const sv = e.target.closest('[data-set]');
  if (sv) {
    const k = sv.dataset.set, raw = sv.dataset.v;
    if (k === 'preset') { if (Mach.PRESETS[raw]) S.rules = Object.assign({}, Mach.PRESETS[raw]); }
    else if (k.startsWith('r.')) { const rk = k.slice(2); S.rules = Mach.normRules(Object.assign({}, S.rules, { [rk]: RNUM.includes(rk) ? +raw : raw })); }
    else S[k] = NUM.includes(k) ? +raw : raw;
    saveSettings(); Sfx.play('tick');
    if (k === 'lang') I18N.lang = S.lang;
    const scroll = $('sheet').scrollTop;
    ({ cpu: showCpuSetup, hotseat: showHotseatSetup, settings: showSettings, lobby: showLobby }[ui.sheet] || (() => {}))();
    $('sheet').scrollTop = scroll;
    render();
    return;
  }
  const c = e.target.closest('[data-c]');
  if (c) { const fn = ui.choice && ui.choice[+c.dataset.c]; hideSheet(); if (fn) fn(); return; }
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'close') { hideSheet(); ui.home = false; render(); }
  else if (a === 'home') showHome();
  else if (a === 'cpu') showCpuSetup();
  else if (a === 'hotseat') showHotseatSetup();
  else if (a === 'online') showOnline();
  else if (a === 'stats') { ui.confirmReset = false; showStats(); }
  else if (a === 'settings') showSettings();
  else if (a === 'rules') showRules();
  else if (a === 'startcpu') { await leaveIfOnline(); startCpu(); }
  else if (a === 'starthot') { await leaveIfOnline(); startHotseat(); }
  else if (a === 'resume') resumeSaved();
  else if (a === 'next') nextRoundGo();
  else if (a === 'again') rematch();
  else if (a === 'reveal') { ui.view = G.cur; ui.revealed = true; ui.sel.clear(); ui.newIds = new Set(); ui.work = null; hideSheet(); ui.turnKey = null; onTurnStart(); }
  else if (a === 'host') hostGame();
  else if (a === 'join') joinGame();
  else if (a === 'hoststart') hostStart();
  else if (a === 'leave') leaveOnline();
  else if (a === 'copycode') { try { await navigator.clipboard.writeText(Net.short(Net.code)); b.textContent = t('copied'); } catch (err) { b.textContent = t('copy_fail'); } }
  else if (a === 'copylink') { try { await navigator.clipboard.writeText(Net.inviteLink()); b.textContent = t('copied'); } catch (err) { const i = $('inviteLink'); if (i) i.select(); b.textContent = t('copy_fail'); } }
  else if (a === 'sharelink') { try { await navigator.share({ title: 'Machiavelli', text: t('share_text'), url: Net.inviteLink() }); } catch (err) {} }
  else if (a === 'resetstats') { if (ui.confirmReset) { ST = blankStats(); saveStats(); ui.confirmReset = false; } else ui.confirmReset = true; showStats(); }
});
async function leaveIfOnline() { if (Net.nr) await Net.leave(); }
$('sheet').addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details.more')) { S.showRules = e.target.open; saveSettings(); } }, true);
$('sheet').addEventListener('change', e => {
  const tg = e.target.closest('[data-tog]');
  if (tg) { const k = tg.dataset.tog; S[k] = tg.checked; saveSettings(); if (k === 'sound') { Sfx.on = S.sound; Sfx.unlock(); } render(); Sfx.play('tick'); }
});
$('sheet').addEventListener('input', e => {
  const n = e.target.closest('[data-name]');
  if (n) { S.hsNames[+n.dataset.name] = n.value.slice(0, 16); saveSettings(); }
  if (e.target.matches('[data-set-name]')) { S.name = e.target.value.slice(0, 16); saveSettings(); }
  if (e.target.id === 'codeIn') e.target.classList.remove('bad');
});
$('sheet').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'codeIn') joinGame(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ov').hidden && ['log', 'rules', 'settings', 'choice'].includes(ui.sheet)) hideSheet(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G && isAuthority()) saveGame(); });

/* ---------- icons ---------- */
const svg = p => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICON = {
  sound: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  mute: svg('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 5M22 9l-5 5"/>'),
  log: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
  set: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  menu: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><path d="M12 17h.01"/>')
};
$('bLog').innerHTML = ICON.log; $('bSet').innerHTML = ICON.set; $('bMenu').innerHTML = ICON.menu; $('bRules').innerHTML = ICON.help;

/* ---------- boot ---------- */
render();
showHome();
ST = Object.assign(blankStats(), (Store.ls('mstats') || {}).v || {});
(async () => {
  await Promise.all([Store.init(), Net.init()]);
  const [stats, saved] = await Promise.all([Store.get('mstats'), Store.get('msave')]);
  ST = Object.assign(blankStats(), stats || {});
  if (saved && Mach.deserialize(saved.g)) ui.saved = saved;
  if (!S.name) { const n = await Store.myName(); if (n) { S.name = n.slice(0, 16); saveSettings(); } }
  if (ui.sheet === 'home') showHome();
})();
function checkInvite() {
  const m = location.hash.match(/join=([A-Za-z0-9-]+)/), code = m && Net.cleanCode(m[1]);
  if (!code || Net.nr || ui.joining) return;
  if (S.name && (() => { try { return sessionStorage.getItem(CODE_KEY) === code; } catch (e) { return false; } })()) { joinGame(code); return; }
  showJoinInvite(code);
}
checkInvite();
window.addEventListener('hashchange', checkInvite);
window.__mach = { get G() { return G; }, ui, S, render, Net, Store, Mach };
}
