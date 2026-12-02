'use strict';
/* =========================================================
   Scala 40 — interface and game flow for every mode:
   vs computer, pass & play, online, daily challenge.
   ========================================================= */
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CPU_NAMES = ['Marco', 'Giulia', 'Nonna Pina'];
const LEVELS = ['easy', 'normal', 'hard'];
const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

/* ---------- settings (this device) ---------- */
const DEF = { lang: (navigator.language || '').toLowerCase().startsWith('it') ? 'it' : 'en', skin: 'french', sound: true, anim: true, coach: false, combos: true, noPlay: false, level: 'normal', nOpp: 2, limit: 101, sort: 'suit', name: '', hsN: 2, hsNames: ['', '', '', ''], hsCpu: 0, onCpu: 0 };
const S = Object.assign({}, DEF, Store.ls('settings') || {});
const saveSettings = () => Store.ls('settings', S);
I18N.lang = S.lang; Sfx.on = S.sound;

let G = null;
const ui = { sel: new Set(), orders: {}, busy: false, pending: false, view: 0, revealed: false, mySeat: 0, evSeen: 0, msg: '', sheet: null, statsKey: null, msgSeen: 0, away: new Set(), coachCache: null, comboCache: null, turnKey: null, saved: null, home: true };
let ST = null, DAILY = {};

/* ---------- seats & permissions ---------- */
const isClient = () => G && G.mode === 'online' && Net.role === 'client';
const isAuthority = () => G && (G.mode !== 'online' || Net.role === 'host');
function viewSeat() {
  if (!G) return 0;
  if (G.mode === 'online') return ui.mySeat;
  if (G.mode === 'hotseat') return ui.view;
  return 0;
}
function handVisible() {
  const v = viewSeat();
  if (!G || v < 0 || !G.players[v]) return false;
  return G.mode !== 'hotseat' || ui.revealed;
}
function mySeatKind(i) { const p = G.players[i]; return isClient() ? p.cid === Net.cid : p.kind === 'human'; }
function canAct() { return !!G && !G.roundOver && !ui.busy && !ui.pending && G.cur === viewSeat() && handVisible() && mySeatKind(G.cur); }
const me = () => G.players[viewSeat()];
function playerName(i) {
  const p = G && G.players[i];
  if (!p) return '?';
  return esc(rawName(i));
}

/* ---------- text formatting hooks for i18n ---------- */
I18N.view = () => G ? viewSeat() : -1;
function rawName(i) {
  const p = G && G.players[i];
  if (!p) return '?';
  return i === viewSeat() && (G.mode === 'cpu' || G.mode === 'daily') ? tx('you') : p.name;
}
const cardText = c => isJ(c) ? tx('joker') : rankText(c.r) + (S.skin === 'italian' ? ' ' + tx('suit' + c.s) : SUIT_SYM[c.s]);
// plain = text for labels/attributes (escaped by the caller); otherwise HTML-safe output
I18N.fmt = (key, val, plain) => {
  const E = plain ? (x => String(x)) : esc;
  const okc = x => Number.isInteger(x) && x >= 0 && x < 108;
  if (key === 'who') return Number.isInteger(val) ? E(rawName(val)) : E(val == null ? '?' : String(val).slice(0, 16));
  if (key === 'c') return okc(val) ? (plain ? cardText(C(val)) : cardLabel(C(val))) : '?';
  if (key === 'cs') return Array.isArray(val) ? val.filter(okc).slice(0, 14).map(x => plain ? cardText(C(x)) : cardLabel(C(x))).join(' ') : '';
  if (key === 'why' || key === 'melds') return typeof val === 'string' ? val : '';  // built internally from t()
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
function cardHTML(c, extra, mark) {
  const mk = mark ? `<i class="mk ${mark}"></i>` : '';
  const aria = esc(isJ(c) ? t('joker') : rankText(c.r) + ' ' + t('suit' + c.s));
  if (isJ(c)) return `<div class="card jk ${extra || ''}" data-id="${c.id}" role="button" tabindex="0" aria-label="${aria}"><div class="tl">★</div><div class="ct">★</div><div class="jt">JOKER</div>${mk}</div>`;
  return `<div class="card ${suitClass(c.s)} ${S.skin === 'italian' ? 'skin-it' : ''} ${extra || ''}" data-id="${c.id}" role="button" tabindex="0" aria-label="${aria}"><div class="tl">${rankText(c.r)}${suitIcon(c.s, 'ts')}</div><div class="ct">${suitIcon(c.s, 'cs')}</div>${mk}</div>`;
}
function miniHTML(c, rep) {
  if (isJ(c)) return `<div class="mini jk"><span>★</span>${rep ? `<small class="${suitClass(rep.s)}">${rankText(rep.r)}${suitIcon(rep.s, 'ms')}</small>` : ''}</div>`;
  return `<div class="mini ${suitClass(c.s)} ${S.skin === 'italian' ? 'skin-it' : ''}"><span>${rankText(c.r)}</span>${suitIcon(c.s, 'ms')}</div>`;
}
const backHTML = cls => `<div class="back ${cls || ''}"></div>`;
function meldMinis(cards, jv) {
  const a = analyze(cards, jv);
  return a ? a.order.map(o => miniHTML(o.c, isJ(o.c) ? jokerStandsFor(a, o) : null)).join('') : cards.map(c => miniHTML(c)).join('');
}
const repText = rep => rankText(rep.r) + (S.skin === 'italian' ? ' ' + tx('suit' + rep.s) : SUIT_SYM[rep.s]);
// "★ = 4♥" style labels for each way the free jokers can be read
function jokerChoiceLabels(cards, base, opts) {
  return opts.map(o => {
    const a = analyze(cards, Object.assign({}, base || {}, o));
    return a.order.filter(x => isJ(x.c) && o[x.c.id] != null).map(x => '★ = ' + repText(jokerStandsFor(a, x))).join(', ');
  });
}

/* ---------- hand order ---------- */
function orderFor(seat) { return ui.orders[seat] || (ui.orders[seat] = []); }
function sortedHand(p, seat) {
  const h = p.hand.slice();
  const rv = r => r === 0 ? 99 : r;
  if (S.sort === 'custom') {
    const ord = orderFor(seat);
    h.forEach(c => { if (ord.indexOf(c.id) < 0) ord.push(c.id); });
    h.sort((a, b) => ord.indexOf(a.id) - ord.indexOf(b.id));
  } else if (S.sort === 'suit') h.sort((a, b) => (isJ(a) - isJ(b)) || a.s - b.s || a.r - b.r);
  else h.sort((a, b) => rv(a.r) - rv(b.r) || a.s - b.s);
  return h;
}
function comboMarks(hand) {
  const key = hand.map(c => c.id).sort((a, b) => a - b).join();
  if (ui.comboCache && ui.comboCache.key === key) return ui.comboCache.map;
  const map = {}, b = bestCombo(hand, 'cards');
  b.melds.forEach((m, gi) => m.forEach(c => { map[c.id] = 'g' + (gi % 6); }));
  hand.forEach(c => { if (!map[c.id] && !isJ(c) && keepScore(c, hand) > 0) map[c.id] = 'half'; });
  ui.comboCache = { key, map };
  return map;
}

/* ---------- messages ---------- */
function say(html) { ui.msg = html; const m = $('msg'); if (m) m.innerHTML = html; }
function logLine(e) { return t(e.k, e.p); }

/* =========================================================
   RENDER
   ========================================================= */
function render() {
  renderHeader();
  if (!G) { $('opps').innerHTML = ''; $('table').innerHTML = ''; $('hand').innerHTML = ''; $('actions').innerHTML = ''; $('info').innerHTML = ''; $('coach').hidden = true; $('stock').innerHTML = ''; $('disc').innerHTML = ''; say(''); return; }
  const v = viewSeat();
  if (handVisible()) { const hs = new Set(me().hand.map(c => c.id)); [...ui.sel].forEach(id => { if (!hs.has(id)) ui.sel.delete(id); }); } else ui.sel.clear();
  // opponents
  const n = G.players.length, seats = [];
  for (let k = v >= 0 ? 1 : 0; k < n; k++) seats.push(((v >= 0 ? v : 0) + k) % n);
  $('opps').innerHTML = seats.map(i => {
    const p = G.players[i], turn = G.cur === i && !G.roundOver;
    const tag = p.kind === 'cpu' ? `<span class="lv">${esc(tx('lvl_' + p.level).charAt(0))}</span>` : (G.mode === 'online' && ui.away.has(i) ? `<span class="lv away">${esc(tx('away'))}</span>` : '');
    return `<div class="opp ${turn ? 'turn' : ''} ${p.out ? 'out' : ''}" data-seat="${i}"><b>${esc(p.name)} ${tag}</b><span class="st">${p.out ? esc(tx('out')) : esc(tx(p.hand.length === 1 ? 'n_card' : 'n_cards', { n: p.hand.length }))}</span> · ${p.opened ? `<span class="ok">${esc(tx('open'))}</span>` : `<span class="st">${esc(tx('closed'))}</span>`}<br><span class="st">${esc(tx('n_pts', { n: p.score }))}</span></div>`;
  }).join('');
  // table
  const targets = canAct() && G.phase === 'play' && me().opened && ui.sel.size > 0;
  let tb = G.table.map((m, i) => `<div class="meld ${targets ? 'target' : ''}" data-m="${i}" role="button" tabindex="0" title="${esc(G.players[m.owner] ? G.players[m.owner].name : '')}">${meldMinis(m.cards, m.jv)}</div>`).join('');
  if (G.staged.length) {
    const own = canAct();
    tb += `<div class="stagedbox"><div class="lbl">${esc(tx('staged_lbl', { pts: stagedPoints(G) }))}${own ? ' — ' + esc(tx('staged_tap')) : ''}</div>${G.staged.map((m, i) => `<div class="meld staged" data-s="${i}" role="button" tabindex="0">${meldMinis(m, (G.stagedJv || [])[i])}</div>`).join('')}</div>`;
  }
  $('table').innerHTML = tb || `<div class="empty">${esc(tx('table_empty'))}</div>`;
  // piles
  const top = G.discard[G.discard.length - 1];
  $('stock').innerHTML = backHTML() + `<span class="cnt">${G.stock.length}</span>`;
  $('disc').innerHTML = top ? cardHTML(top) + (G.discard.length > 1 ? `<span class="cnt">${G.discard.length}</span>` : '') : '<div class="slot"></div>';
  const drawNow = canAct() && G.phase === 'draw';
  $('stock').classList.toggle('glow', drawNow); $('disc').classList.toggle('glow', drawNow && !!top);
  $('msg').innerHTML = ui.msg;
  // info line
  const info = $('info');
  info.classList.toggle('turn', canAct());
  if (v < 0) info.innerHTML = `<span>${esc(tx('watching'))}</span>`;
  else if (!handVisible()) info.innerHTML = `<span>${esc(tx('hidden_hand', { who: G.players[v].name }))}</span>`;
  else {
    const p = me(), who = G.mode === 'hotseat' || G.mode === 'online' ? `<b>${esc(p.name)}</b> · ` : '';
    info.innerHTML = `<span>${who}${p.opened ? `<b>${esc(tx('opened_ok'))}</b>` : esc(tx('need40'))}</span><span>${esc(tx(p.hand.length === 1 ? 'n_card' : 'n_cards', { n: p.hand.length }))} · <b>${p.hand.reduce((s, c) => s + penalty(c), 0)}</b> ${esc(tx('in_hand'))} · ${esc(tx('score'))} <b>${p.score}</b></span>`;
  }
  renderCoach();
  // hand
  if (handVisible()) {
    const p = me(), marks = S.combos ? comboMarks(p.hand) : {};
    $('hand').innerHTML = sortedHand(p, v).map(c => cardHTML(c, (ui.sel.has(c.id) ? 'sel ' : '') + (ui.newIds && ui.newIds.has(c.id) ? 'new' : ''), marks[c.id])).join('');
  } else if (v >= 0 && G.players[v]) {
    const k = G.players[v].hand.length;
    $('hand').innerHTML = `<div class="hiddenhand">${Array.from({ length: Math.min(k, 14) }, () => backHTML('sm')).join('')}</div>`;
  } else $('hand').innerHTML = '';
  renderActions();
}
function renderHeader() {
  $('rd').textContent = G ? t('round_n', { n: G.round }) + (G.mode === 'daily' ? ' · ' + t('daily') : G.mode === 'online' ? ' · ' + Net.short(G.code) : '') : '';
  $('bSound').innerHTML = S.sound ? ICON.sound : ICON.mute;
  $('bSound').setAttribute('aria-label', t(S.sound ? 'sound_on' : 'sound_off'));
  ['bLog', 'bSet', 'bRules', 'bMenu'].forEach(id => $(id).setAttribute('aria-label', t({ bLog: 'log', bSet: 'settings', bRules: 'rules', bMenu: 'menu' }[id])));
}
function renderActions() {
  const a = $('actions');
  if (G.roundOver) { a.innerHTML = `<button class="btn go" data-a="results">${esc(tx('results'))}</button>`; return; }
  if (!canAct()) {
    const cur = G.players[G.cur];
    let html = '';
    if (G.mode === 'hotseat' && cur.kind === 'human' && !ui.busy) html = `<button class="btn go" data-a="handoff">${esc(tx('show_cards_of', { who: cur.name }))}</button>`;
    else if (ui.pending) html = `<div class="wait">${esc(tx('wait_host'))}</div>`;
    else {
      html = `<div class="wait">${esc(tx('wait_playing', { who: cur.name }))}</div>`;
      if (G.mode === 'online' && Net.role === 'host' && cur.kind === 'remote' && ui.away.has(G.cur)) html += `<button class="btn alt" data-a="replace">${esc(tx('let_cpu', { who: cur.name }))}</button>`;
    }
    a.innerHTML = html + (handVisible() ? `<button class="btn alt sm" data-a="sort">${esc(tx('sort_' + S.sort))}</button>` : '');
    return;
  }
  const n = ui.sel.size, b = [];
  if (G.phase === 'draw') {
    b.push(`<button class="btn go" data-a="draw">${esc(tx('b_draw'))}</button>`, `<button class="btn" data-a="take" ${G.discard.length ? '' : 'disabled'}>${esc(tx('b_take'))}</button>`);
  } else {
    b.push(`<button class="btn" data-a="meld" ${n >= 3 ? '' : 'disabled'}>${esc(tx('b_meld'))}</button>`);
    if (G.staged.length) b.push(`<button class="btn go" data-a="open" ${stagedPoints(G) >= OPEN_MIN ? '' : 'disabled'}>${esc(tx('b_open', { pts: stagedPoints(G) }))}</button>`, `<button class="btn alt" data-a="undo">${esc(tx('b_undo'))}</button>`);
    b.push(`<button class="btn go" data-a="discard" ${n === 1 ? '' : 'disabled'}>${esc(tx('b_discard'))}</button>`);
    if (G.took && G.tookUnopened && inHand(me(), G.took)) b.push(`<button class="btn alt" data-a="putback">${esc(tx('b_putback'))}</button>`);
    b.push(`<button class="btn alt" data-a="hint">${esc(tx('b_hint'))}</button>`);
  }
  b.push(`<button class="btn alt" data-a="sort">${esc(tx('sort_' + S.sort))}</button>`);
  a.innerHTML = b.join('');
}

/* ---------- coach ---------- */
function coachAdvice() {
  if (!S.coach || !canAct()) return null;
  const v = viewSeat(), p = me();
  const key = [G.id, G.round, G.evN, G.phase, p.hand.map(c => c.id).join('.'), G.staged.length].join('|');
  if (ui.coachCache && ui.coachCache.key === key) return ui.coachCache.adv;
  const lines = []; let show = null;
  if (G.phase === 'draw') {
    const top = G.discard[G.discard.length - 1];
    if (top) {
      const h = p.hand.concat([top]), max = h.length - 1;
      if (p.opened && G.table.some(m => canAttach(m, [top]))) lines.push(t('coach_take_attach', { c: top.id }));
      else if (p.opened && bestCombo(h, 'cards', { must: top, max }).melds.length) lines.push(t('coach_take_meld', { c: top.id }));
      else if (!p.opened) {
        const b = bestCombo(h, 'points', { must: top, max });
        lines.push(b.points >= OPEN_MIN ? t('coach_take_open', { c: top.id, pts: b.points }) : t('coach_draw', { c: top.id }));
      } else lines.push(t('coach_draw', { c: top.id }));
    }
  } else {
    const took = G.took && inHand(p, G.took) ? G.took : null;
    if (took && G.tookUnopened) lines.push(t('coach_took', { c: took.id }));
    if (!p.opened) {
      const st = stagedPoints(G);
      const b = bestCombo(p.hand, 'points', { must: G.tookUnopened && took ? took : null, max: p.hand.length - 1 });
      if (st >= OPEN_MIN) lines.push(t('coach_tap_open', { pts: st }));
      else if (st + b.points >= OPEN_MIN && b.melds.length) { lines.push(t('coach_open', { pts: st + b.points, melds: b.melds.map(m => meldLabel(m)).join(' + ') })); show = b.melds[0]; }
      else lines.push(t('coach_noopen', { pts: st + b.points }));
    } else {
      for (const c of p.hand) {
        if (isJ(c)) continue;
        if (G.table.some(m => trySwap(m, c))) { lines.push(t('coach_swap', { c: c.id })); show = [c]; break; }
      }
      const b = bestCombo(p.hand, 'cards', { max: p.hand.length - 1 });
      if (b.melds.length) { lines.push(t('coach_meld', { melds: b.melds.map(m => meldLabel(m)).join(' + ') })); show = show || b.melds[0]; }
      const att = p.hand.length > 1 && p.hand.find(c => !isJ(c) && playable(G, c));
      if (att) { lines.push(t('coach_attach', { c: att.id })); show = show || [att]; }
    }
    if (!G.staged.length && !show) {
      let cands = p.hand.filter(c => !isJ(c) && !(took && c.id === took.id) && !blockedDiscard(G, p, c));
      if (!cands.length) cands = p.hand.filter(c => !(took && c.id === took.id));
      if (cands.length) {
        const best = cands.map(c => ({ c, s: discardScore(G, v, c, 'hard') })).sort((a, b) => a.s - b.s)[0].c;
        const why = [];
        const plain = keepScore(best, p.hand), smart = keepScore(best, p.hand, seenCounts(G, p));
        if (plain + penalty(best) * 0.12 <= 0) why.push(t('why_lonely'));
        else if (smart < plain - 0.5) why.push(t('why_dead'));
        else why.push(t('why_weak'));
        if (penalty(best) >= 10) why.push(t('why_high', { n: penalty(best) }));
        lines.push(t('coach_disc', { c: best.id, why: why.join(', ') }));
        show = [best];
      }
    }
  }
  const thr = G.players.map((q, i) => ({ q, i })).filter(o => o.i !== v && !o.q.out && o.q.hand.length <= 3);
  if (thr.length) lines.push(t('coach_threat', { who: thr[0].i, n: thr[0].q.hand.length }));
  const adv = { lines: lines.slice(0, 3), show: show ? show.map(c => c.id) : null };
  ui.coachCache = { key, adv };
  return adv;
}
function meldLabel(m) { const a = analyze(m); return (a ? a.order.map(o => o.c) : m).map(cardLabel).join(''); }
function renderCoach() {
  const box = $('coach'), adv = coachAdvice();
  if (!adv || !adv.lines.length) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<span class="ct">${esc(tx('coach'))}</span><span class="cx">${adv.lines.join('<br>')}</span>${adv.show ? `<button class="btn alt sm" data-a="coachshow">${esc(tx('show_me'))}</button>` : ''}`;
}

/* =========================================================
   ANIMATION + SOUND for game events
   ========================================================= */
function rectOf(el) { return el ? el.getBoundingClientRect() : null; }
function seatRect(seat) {
  if (seat === viewSeat() && handVisible()) { const cards = $('hand').querySelectorAll('.card'); return rectOf(cards[cards.length - 1] || $('hand')); }
  return rectOf(document.querySelector(`#opps [data-seat="${seat}"]`)) || rectOf($('hand'));
}
function handCardRect(seat, id) {
  if (seat === viewSeat() && handVisible()) { const el = $('hand').querySelector(`.card[data-id="${id}"]`); if (el) return rectOf(el); }
  return seatRect(seat);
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
  const stockR = rectOf($('stock')), discR = rectOf($('disc')), tableR = rectOf($('table'));
  const tableTarget = tableR ? { left: tableR.left + tableR.width / 2 - 20, top: tableR.bottom - 60, width: 40, height: 40 } : null;
  const newIds = new Set();
  for (const e of evs) {
    const face = Number.isInteger(e.c) ? cardHTML(C(e.c)) : '';
    switch (e.t) {
      case 'deal':
        Sfx.play('shuffle');
        if (anim) { const ps = []; G.players.forEach((p, i) => { for (let k = 0; k < 2; k++) ps.push(fly(backHTML(), stockR, seatRect(i), (i * 2 + k) * 45, 0.7)); }); await Promise.all(ps); }
        break;
      case 'draw':
        Sfx.play('draw');
        if (e.p === v) newIds.add(e.c);
        if (anim) await fly(backHTML(), stockR, seatRect(e.p), 0, e.p === v ? 1 : 0.6);
        break;
      case 'take':
        Sfx.play('draw');
        if (e.p === v) newIds.add(e.c);
        if (anim) await fly(face, discR, seatRect(e.p), 0, e.p === v ? 1 : 0.6);
        break;
      case 'putback': case 'discard':
        Sfx.play('place');
        if (anim) await fly(face, handCardRect(e.p, e.c), discR, 0, 1);
        break;
      case 'stage': case 'meld':
        Sfx.play('meld');
        if (anim && !(e.t === 'meld' && e.st)) await Promise.all((e.cs || []).map((id, k) => fly(cardHTML(C(id)), handCardRect(e.p, id), tableTarget, k * 50, 0.6)));
        if (e.p === v && ST && e.t === 'meld' && e.st == null) { /* counted at open */ }
        break;
      case 'attach': {
        Sfx.play('place');
        const mr = rectOf(document.querySelector(`#table [data-m="${e.m}"]`)) || tableTarget;
        if (anim) await Promise.all((e.cs || []).map((id, k) => fly(cardHTML(C(id)), handCardRect(e.p, id), mr, k * 50, 0.6)));
        break;
      }
      case 'swap': {
        Sfx.play('joker');
        const mr = rectOf(document.querySelector(`#table [data-m="${e.m}"]`)) || tableTarget;
        if (e.p === v) newIds.add(e.j);
        if (anim) await Promise.all([fly(face, handCardRect(e.p, e.c), mr, 0, 0.6), fly(cardHTML(C(e.j)), mr, seatRect(e.p), 120, e.p === v ? 1 : 0.6)]);
        if (e.p === v && ST && G.mode !== 'hotseat') { ST.jokers = (ST.jokers || 0) + 1; saveStats(); }
        break;
      }
      case 'open':
        Sfx.play('open');
        if (e.p === v && ST && G.mode !== 'hotseat' && e.pts > (ST.bestOpen || 0)) { ST.bestOpen = e.pts; saveStats(); }
        break;
      case 'end':
        if (v >= 0 && G.mode !== 'hotseat') Sfx.play(e.w === v ? 'win' : 'lose'); else Sfx.play('win');
        break;
    }
  }
  if (newIds.size) { ui.newIds = newIds; }
}
async function afterMutation(extra) {
  await processEvents();
  render();
  if (G && G.mode === 'online' && Net.role === 'host') Net.broadcast(encodeState(G, extra));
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
  const step = async (fn, wait) => { await sleep(fast ? wait / 3 : wait); if (G !== g) return false; fn(G, pi); await afterMutation(); return G === g; };
  const summary = () => { say(G.log.filter(e => e.n > startLog && e.k !== 'log_round').map(logLine).join(' · ')); };
  if (!(await step(aiStepDraw, 500))) return;
  summary();
  if (!(await step(aiStepPlay, 450))) return;
  summary();
  if (!(await step(aiStepDiscard, 350))) return;
  summary();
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
    ui.turnKey = tk; ui.newIds = ui.newIds || new Set();
    Sfx.play('turn');
    const yt = `<em>${esc(tx('your_turn'))}</em>`;
    say(ui.msg && ui.msg.length < 400 && !ui.msg.includes(yt) ? ui.msg + '<br>' + yt : yt);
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
  const seat = G.cur, res = act(G, seat, a);
  if (!res.ok) { Sfx.play('error'); say(t(res.k, Object.assign({ who: seat }, res.p))); render(); return; }
  ui.newIds = new Set();
  if (['meld', 'attach', 'swap', 'discard', 'open'].includes(a.type)) ui.sel.clear();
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
  if (!G || !isAuthority()) return;
  if (G.over) { Store.set('save', null); showHome(); return; }
  hideSheet();
  nextRound(G);
  ui.newIds = new Set(); ui.orders = {}; ui.sel.clear(); ui.revealed = false; say('');
  afterMutation().then(pump);
}

/* ---------- starting games ---------- */
function launch(g) {
  G = g; ui.sel.clear(); ui.orders = {}; ui.evSeen = 0; ui.revealed = false; ui.newIds = new Set(); ui.turnKey = null; ui.statsKey = null; ui.home = false;
  ui.view = G.players.findIndex(p => p.kind === 'human'); if (ui.view < 0) ui.view = 0;
  dealRound(G);
  hideSheet(); say(''); render();
  afterMutation().then(pump);
}
function startCpu() {
  const players = [{ name: S.name || t('you'), kind: 'human' }].concat(CPU_NAMES.slice(0, S.nOpp).map(name => ({ name, kind: 'cpu', level: S.level })));
  launch(newGame({ mode: 'cpu', players, limit: S.limit, rules: { noPlayDiscard: S.noPlay } }));
}
function startHotseat() {
  const humans = Array.from({ length: S.hsN }, (_, i) => ({ name: (S.hsNames[i] || '').trim().slice(0, 16) || t('player_n', { n: i + 1 }), kind: 'human' }));
  const cpus = CPU_NAMES.slice(0, Math.min(S.hsCpu, 4 - S.hsN)).map(name => ({ name, kind: 'cpu', level: S.level }));
  launch(newGame({ mode: 'hotseat', players: humans.concat(cpus), limit: S.limit, rules: { noPlayDiscard: S.noPlay } }));
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function startDaily() {
  const date = today(), practice = !!DAILY[date];
  if (!practice) { DAILY[date] = { started: 1 }; Store.set('daily', DAILY); }
  const players = [{ name: S.name || t('you'), kind: 'human' }, { name: 'Marco', kind: 'cpu', level: 'normal' }, { name: 'Giulia', kind: 'cpu', level: 'normal' }];
  launch(newGame({ mode: 'daily', players, limit: 101, rules: { noPlayDiscard: false }, seed: hashStr('scala40-daily-' + date), dealer: 2, daily: { date, practice } }));
}

/* ---------- saving ---------- */
function saveGame() {
  if (!G || !isAuthority()) return;
  if (G.over) { Store.set('save', null); ui.saved = null; return; }
  const meta = { g: serializeGame(G), at: Date.now(), mode: G.mode, round: G.round, names: G.players.map(p => p.name).join(', ') };
  ui.saved = meta; Store.set('save', meta);
}
async function resumeSaved() {
  const s = ui.saved || await Store.get('save');
  const g = s && deserializeGame(s.g);
  if (!g) { ui.saved = null; Store.set('save', null); showHome(); return; }
  if (g.mode === 'online') {
    if (!Net.available()) { toastSheet(t('online_unavail')); return; }
    try { await Net.enter(g.code, 'host', S.name || t('host')); } catch (e) { toastSheet(t('online_fail')); return; }
    const hs = g.players.findIndex(p => p.kind === 'human'); if (hs >= 0) g.players[hs].cid = Net.cid;
    ui.mySeat = hs;
  }
  G = g; ui.evSeen = G.evN; ui.sel.clear(); ui.orders = {}; ui.revealed = false; ui.turnKey = null; ui.home = false; ui.newIds = new Set();
  ui.view = G.mode === 'hotseat' ? -1 : G.players.findIndex(p => p.kind === 'human');
  if (ui.view < 0 && G.mode !== 'hotseat') ui.view = 0;
  hideSheet(); say(esc(tx('resumed'))); render();
  if (G.mode === 'online') Net.broadcast(encodeState(G));
  pump();
}

/* ---------- stats ---------- */
function blankStats() { return { games: 0, wins: 0, rounds: 0, roundsWon: 0, pen: 0, bestClose: 0, bestOpen: 0, jokers: 0, lv: { easy: [0, 0], normal: [0, 0], hard: [0, 0] }, online: [0, 0], lastKey: '' }; }
function saveStats() { if (ST) Store.set('stats', ST); }
function recordStats() {
  const v = viewSeat();
  if (!ST || !G || !G.result || G.mode === 'hotseat' || v < 0) return;
  const key = G.id + ':' + G.round;
  if (ST.lastKey === key) return;
  ST.lastKey = key;
  const r = G.result, row = r.rows.find(x => x.i === v);
  ST.rounds++;
  if (row) ST.pen += row.pen;
  if (r.w === v) { ST.roundsWon++; const tn = G.turns[v] || 0; if (tn && (!ST.bestClose || tn < ST.bestClose)) ST.bestClose = tn; }
  if (r.over && G.mode !== 'daily') {
    ST.games++; const won = r.champ === v; if (won) ST.wins++;
    if (G.mode === 'cpu') { const lv = (G.players.find(p => p.kind === 'cpu') || {}).level || 'normal'; ST.lv[lv] = ST.lv[lv] || [0, 0]; ST.lv[lv][0]++; if (won) ST.lv[lv][1]++; }
    if (G.mode === 'online') { ST.online[0]++; if (won) ST.online[1]++; }
  }
  if (G.mode === 'daily' && G.daily && !G.daily.practice) {
    const turns = r.w === 0 ? (G.turns[0] || 0) : 0;
    DAILY[G.daily.date] = { t: turns, done: 1 };
    Store.set('daily', DAILY);
    Store.dailySubmit(G.daily.date, turns);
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
const back = (to) => `<button class="btn alt" data-a="${to || 'home'}">${esc(tx('back'))}</button>`;

function showHome() {
  ui.home = true;
  const live = G && !G.over && !(G.roundOver && G.result && G.result.over);
  const saved = ui.saved && (!G || G.over) ? ui.saved : null;
  sheet(`<a class="hublink" href="./">← Board Games with Tessa</a>
  <nav class="gswitch" aria-label="Game"><a class="on" aria-current="page">Scala 40</a><a href="machiavelli.html">Machiavelli</a></nav>
  <div class="brand"><div class="fan">${[C(0), C(14 + 12), C(104), C(39 + 10), C(13)].map(c => cardHTML(c)).join('')}</div><h2>Scala 40</h2><p class="sub">${esc(tx('tagline'))}</p></div>
  ${live ? `<button class="btn big go" data-a="close">${esc(tx('back_to_game'))}</button>` : ''}
  ${saved ? `<button class="btn big go" data-a="resume">${esc(tx('continue_game', { n: saved.round }))}<small>${esc(saved.names || '')}</small></button>` : ''}
  <div class="modes">
    <button class="mode" data-a="cpu"><b>${esc(tx('m_cpu'))}</b><span>${esc(tx('m_cpu_d'))}</span></button>
    <button class="mode" data-a="hotseat"><b>${esc(tx('m_hot'))}</b><span>${esc(tx('m_hot_d'))}</span></button>
    <button class="mode" data-a="online"><b>${esc(tx('m_online'))}</b><span>${esc(tx('m_online_d'))}</span></button>
    <button class="mode" data-a="daily"><b>${esc(tx('m_daily'))}</b><span>${esc(DAILY[today()] && DAILY[today()].done ? t('daily_done_short', { n: DAILY[today()].t }) : t('m_daily_d'))}</span></button>
  </div>
  <div class="row">${['stats', 'settings', 'rules'].map(k => `<button class="btn alt" data-a="${k}">${esc(tx(k))}</button>`).join('')}</div>`, 'home');
}
function showCpuSetup() {
  sheet(`<h2>${esc(tx('m_cpu'))}</h2>
  <h3>${esc(tx('opponents'))}</h3>${seg('nOpp', S.nOpp, [[1, '1'], [2, '2'], [3, '3']])}
  <h3>${esc(tx('difficulty'))}</h3>${seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)]))}
  <p class="note">${esc(tx('lvl_note_' + S.level))}</p>
  <h3>${esc(tx('out_at'))}</h3>${seg('limit', S.limit, [[101, '101'], [201, '201']])}
  <div class="row">${back()}<button class="btn go" data-a="startcpu">${esc(tx('deal'))}</button></div>`, 'cpu');
}
function showHotseatSetup() {
  const inputs = Array.from({ length: S.hsN }, (_, i) => `<input class="inp" data-name="${i}" maxlength="16" placeholder="${esc(tx('player_n', { n: i + 1 }))}" value="${esc(S.hsNames[i] || '')}" aria-label="${esc(tx('player_n', { n: i + 1 }))}">`).join('');
  const maxCpu = 4 - S.hsN; if (S.hsCpu > maxCpu) S.hsCpu = maxCpu;
  sheet(`<h2>${esc(tx('m_hot'))}</h2><p class="note">${esc(tx('hot_note'))}</p>
  <h3>${esc(tx('people'))}</h3>${seg('hsN', S.hsN, [[2, '2'], [3, '3'], [4, '4']])}<div class="names">${inputs}</div>
  <h3>${esc(tx('cpu_players'))}</h3>${seg('hsCpu', S.hsCpu, Array.from({ length: maxCpu + 1 }, (_, i) => [i, String(i)]))}
  ${S.hsCpu ? `<h3>${esc(tx('difficulty'))}</h3>${seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)]))}` : ''}
  <h3>${esc(tx('out_at'))}</h3>${seg('limit', S.limit, [[101, '101'], [201, '201']])}
  <div class="row">${back()}<button class="btn go" data-a="starthot">${esc(tx('deal'))}</button></div>`, 'hotseat');
}
function showHandoff() {
  const p = G.players[G.cur];
  sheet(`<div class="handoff"><div class="fan small">${backHTML()}${backHTML()}${backHTML()}</div><h2>${esc(tx('pass_to', { who: p.name }))}</h2><p>${esc(tx('look_away'))}</p>
  <button class="btn big go" data-a="reveal" autofocus>${esc(tx('im_ready', { who: p.name }))}</button></div>`, 'handoff');
}
function showRoundEnd() {
  const r = G.result; if (!r) return;
  const v = viewSeat();
  const rows = r.rows.map(x => { const p = G.players[x.i]; return `<tr><td>${esc(p.name)}${x.i === r.w ? ' <span class="cup">' + esc(tx('closed_it')) + '</span>' : ''}<div class="left">${(x.hand || []).filter(i => Number.isInteger(i) && i >= 0 && i < 108).map(i => miniHTML(C(i))).join('')}</div></td><td class="n">+${x.pen | 0}</td><td class="n"><b>${x.total | 0}</b></td><td>${x.out ? esc(tx('out')) : ''}</td></tr>`; }).join('');
  let title, sub = '';
  if (G.mode === 'daily') {
    if (r.w === 0) title = t('daily_win', { n: G.turns[0] || 0 });
    else title = t('daily_lose', { who: G.players[r.w].name });
    sub = `<p class="note">${esc(G.daily && G.daily.practice ? t('daily_practice') : t('daily_recorded'))}</p>`;
  } else if (r.over) {
    title = r.champ === v && G.mode !== 'hotseat' ? t('you_win_game') : t('wins_game', { who: G.players[r.champ].name });
  } else title = r.w === v && G.mode !== 'hotseat' ? t('you_closed') : t('closed_round', { who: G.players[r.w].name });
  const btn = G.mode === 'daily'
    ? `<button class="btn alt" data-a="board">${esc(tx('leaderboard'))}</button><button class="btn go" data-a="home">${esc(tx('done'))}</button>`
    : isAuthority() ? (r.over ? `<button class="btn go" data-a="home">${esc(tx('new_game'))}</button>` : `<button class="btn go" data-a="next">${esc(tx('next_round'))}</button>`)
      : `<div class="wait dark">${esc(r.over ? t('game_over') : t('wait_next'))}</div><button class="btn alt" data-a="leave">${esc(tx('leave'))}</button>`;
  sheet(`<h2>${esc(title)}</h2>${sub}<table class="res"><tr><th>${esc(tx('player'))}</th><th class="n">${esc(tx('round'))}</th><th class="n">${esc(tx('total'))}</th><th></th></tr>${rows}</table>
  ${G.mode !== 'daily' ? `<p class="note">${esc(tx('limit_note', { n: G.limit }))}</p>` : ''}<div class="row">${btn}</div>`, 'round');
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
  <div class="togs">
  ${tog('sound', S.sound, t('sound'))}
  ${tog('anim', S.anim, t('animations'), reduceMotion ? t('reduced_motion') : '')}
  ${tog('coach', S.coach, t('coach_mode'), t('coach_note'))}
  ${tog('combos', S.combos, t('combos'), t('combos_note'))}
  ${tog('noPlay', S.noPlay, t('rule_noplay'), t('rule_noplay_note'))}
  </div>
  <div class="row">${G && !ui.home ? `<button class="btn go" data-a="close">${esc(tx('done'))}</button>` : back()}</div>`, 'settings');
}
function showRules() {
  sheet(t('rules_html') + `<div class="row">${G && !ui.home ? `<button class="btn go" data-a="close">${esc(tx('got_it'))}</button>` : back()}</div>`, 'rules');
}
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
  sheet(`<h2>${esc(tx('stats'))}</h2>
  <div class="stats">${cell('st_games', s.games)}${cell('st_wins', pct(s.wins, s.games))}${cell('st_rounds', s.rounds)}${cell('st_closed', pct(s.roundsWon, s.rounds))}${cell('st_avg', s.rounds ? Math.round(s.pen / s.rounds) : '—')}${cell('st_fast', s.bestClose || '—')}${cell('st_open', s.bestOpen || '—')}${cell('st_jokers', s.jokers || 0)}</div>
  <table class="res"><tr><th>${esc(tx('difficulty'))}</th><th class="n">${esc(tx('st_games'))}</th><th class="n">${esc(tx('st_won'))}</th><th class="n">%</th></tr>${lv}<tr><td>${esc(tx('m_online'))}</td><td class="n">${s.online[0]}</td><td class="n">${s.online[1]}</td><td class="n">${pct(s.online[1], s.online[0])}</td></tr></table>
  <p class="note">${esc(tx(Store.db ? 'stats_synced' : 'stats_local'))}</p>
  <div class="row">${back()}<button class="btn alt" data-a="resetstats">${esc(ui.confirmReset ? t('sure') : t('reset'))}</button></div>`, 'stats');
}
async function showDaily() {
  const d = today(), rec = DAILY[d];
  const status = rec && rec.done ? (rec.t ? t('daily_done', { n: rec.t }) : t('daily_failed')) : rec ? t('daily_started') : t('daily_fresh');
  sheet(`<h2>${esc(tx('m_daily'))}</h2><p class="note">${esc(tx('daily_rules'))}</p>
  <div class="dailycard"><span>${esc(d)}</span><b>${esc(status)}</b></div>
  <div class="row">${back()}<button class="btn go" data-a="startdaily">${esc(rec ? t('practice') : t('play'))}</button></div>
  <h3>${esc(tx('leaderboard'))}</h3><div id="board" class="board"><p class="note">${esc(Store.db ? t('loading') : t('board_off'))}</p></div>`, 'daily');
  if (!Store.db) return;
  const rows = await Store.dailyBoard(d);
  const el = $('board'); if (!el || ui.sheet !== 'daily') return;
  if (!rows) { el.innerHTML = `<p class="note">${esc(tx('board_err'))}</p>`; return; }
  if (!rows.length) { el.innerHTML = `<p class="note">${esc(tx('board_empty'))}</p>`; return; }
  el.innerHTML = `<ol>${rows.slice(0, 50).map(r => `<li class="${r.me ? 'me' : ''}"><span>${esc(r.me ? t('you') : (r.name || t('someone')))}</span><b>${r.t ? esc(tx('n_turns', { n: r.t })) : '—'}</b></li>`).join('')}</ol>`;
}
async function showBoardOnly() { await showDaily(); }

/* ---------- online sheets ---------- */
function showOnline() {
  if (!Net.available()) {
    sheet(`<h2>${esc(tx('m_online'))}</h2><p>${esc(tx('online_unavail'))}</p><p class="note">${esc(tx('online_howto'))}</p><div class="row">${back()}</div>`, 'online');
    return;
  }
  if (Net.nr && !(G && G.mode === 'online')) return showLobby();
  let last = ''; try { last = sessionStorage.getItem('s40_code') || ''; } catch (e) {}
  sheet(`<h2>${esc(tx('m_online'))}</h2><p class="note">${esc(tx('online_howto'))}</p>
  <h3>${esc(tx('your_name'))}</h3><input class="inp" data-set-name maxlength="16" value="${esc(S.name)}" placeholder="${esc(tx('you'))}" aria-label="${esc(tx('your_name'))}">
  <div class="row"><button class="btn go" data-a="host">${esc(tx('create_game'))}</button></div>
  <h3>${esc(tx('join_game'))}</h3><div class="row"><input class="inp" id="codeIn" maxlength="24" placeholder="abcde" value="${esc(last)}" aria-label="${esc(tx('game_code'))}" autocapitalize="off" autocomplete="off"><button class="btn" data-a="join">${esc(tx('join'))}</button></div>
  <p class="note">${esc(tx('privacy_note'))}</p>
  <div class="row">${back()}</div>`, 'online');
}
function showLobby() {
  const lob = Net.lobby(), host = Net.role === 'host';
  const humans = lob.slice(0, 4), maxCpu = 4 - humans.length;
  if (S.onCpu > maxCpu) S.onCpu = Math.max(0, maxCpu);
  const list = humans.map(p => `<li><span>${esc(p.name)}${p.me ? ' (' + esc(tx('you')) + ')' : ''}</span>${p.host ? `<b>${esc(tx('host'))}</b>` : ''}</li>`).join('') + (lob.length > 4 ? `<li class="note">${esc(tx('room_full'))}</li>` : '');
  sheet(`<h2>${esc(tx(host ? 'your_game' : 'joined_game'))}</h2>
  <div class="code"><span>${esc(tx('game_code'))}</span><b>${esc(Net.short(Net.code))}</b><button class="btn alt sm" data-a="copycode">${esc(tx('copy'))}</button></div>
  ${host ? `<div class="invite"><input class="inp" id="inviteLink" readonly value="${esc(Net.inviteLink())}" aria-label="${esc(tx('invite_link'))}"><div class="row"><button class="btn go" data-a="copylink">${esc(tx('copy_link'))}</button>${navigator.share ? `<button class="btn alt" data-a="sharelink">${esc(tx('share'))}</button>` : ''}</div></div>` : ''}
  <p class="note">${esc(tx(host ? 'share_code' : 'wait_start'))}</p>
  <h3>${esc(tx('players_here'))}</h3><ul class="lobby">${list || `<li>${esc(tx('connecting'))}</li>`}</ul>
  ${host ? `<h3>${esc(tx('cpu_players'))}</h3>${seg('onCpu', S.onCpu, Array.from({ length: maxCpu + 1 }, (_, i) => [i, String(i)]))}
  ${S.onCpu ? seg('level', S.level, LEVELS.map(l => [l, t('lvl_' + l)])) : ''}
  <h3>${esc(tx('out_at'))}</h3>${seg('limit', S.limit, [[101, '101'], [201, '201']])}` : ''}
  <div class="row"><button class="btn alt" data-a="leave">${esc(tx('leave'))}</button>${host ? `<button class="btn go" data-a="hoststart" ${humans.length + S.onCpu >= 2 ? '' : 'disabled'}>${esc(tx('start_game'))}</button>` : ''}</div>`, 'lobby');
}
async function hostGame() {
  sheet(`<p>${esc(tx('connecting'))}</p>`, 'connecting');
  try { await Net.enter(Net.newCode(), 'host', S.name || t('host')); } catch (e) { toastSheet(t('online_fail')); return; }
  try { sessionStorage.setItem('s40_code', Net.code); } catch (e) {}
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
  try { sessionStorage.setItem('s40_code', code); } catch (e) {}
  setJoinHash(code);
  if (G && G.mode === 'online') hideSheet(); else showLobby();
}
function setJoinHash(code) { try { history.replaceState(null, '', code ? '#join=' + Net.short(code) : location.pathname + location.search); } catch (e) {} }
function showJoinInvite(code) {
  if (!Net.available()) return showOnline();
  sheet(`<h2>${esc(tx('invited'))}</h2><p class="note">${esc(tx('invited_d', { code: Net.short(code) }))}</p>
  <h3>${esc(tx('your_name'))}</h3><input class="inp" data-set-name maxlength="16" value="${esc(S.name)}" placeholder="${esc(tx('you'))}" aria-label="${esc(tx('your_name'))}" autofocus>
  <input type="hidden" id="codeIn" value="${esc(code)}">
  <div class="row"><button class="btn alt" data-a="home">${esc(tx('back'))}</button><button class="btn go" data-a="join">${esc(tx('join'))}</button></div>`, 'online');
}
function hostStart() {
  const lob = Net.lobby().slice(0, 4);
  const players = [{ name: S.name || t('host'), kind: 'human', cid: Net.cid }]
    .concat(lob.filter(p => !p.me).slice(0, 3).map(p => ({ name: p.name, kind: 'remote', cid: p.cid })));
  CPU_NAMES.slice(0, Math.min(S.onCpu, 4 - players.length)).forEach(name => players.push({ name, kind: 'cpu', level: S.level }));
  if (players.length < 2) return;
  const g = newGame({ mode: 'online', players, limit: S.limit, rules: { noPlayDiscard: S.noPlay }, code: Net.code });
  ui.mySeat = 0; ui.away = new Set();
  launch(g);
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
  if (!a || typeof a !== 'object' || ACTIONS.indexOf(a.type) < 0) return null;
  const o = { type: a.type };
  if (a.ids != null) { if (!Array.isArray(a.ids) || a.ids.length > 14 || !a.ids.every(x => okInt(x, 0, 107))) return null; o.ids = a.ids.slice(); }
  if (a.m != null) { if (!okInt(a.m, 0, 60)) return null; o.m = a.m; }
  if (a.id != null) { if (!okInt(a.id, 0, 107)) return null; o.id = a.id; }
  if (a.i != null) { if (!okInt(a.i, 0, 10)) return null; o.i = a.i; }
  if (a.jv != null) {
    if (typeof a.jv !== 'object' || Array.isArray(a.jv)) return null;
    const ks = Object.keys(a.jv); if (ks.length > 4) return null;
    o.jv = {};
    for (const k of ks) { const id = +k, v = a.jv[k]; if (!okInt(id, 104, 107) || !okInt(v, 0, 14)) return null; o.jv[id] = v; }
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
  Net.broadcast(encodeState(G));
  render();
};
async function onRemoteAct(m) {
  const d = m.data;
  if (!G || G.mode !== 'online' || Net.role !== 'host' || !d || typeof d.cid !== 'string') return;
  const seat = G.players.findIndex(p => p.kind === 'remote' && p.cid === d.cid);
  const a = sanitizeAction(d.a);
  if (seat < 0 || !a) return;
  let waited = 0; while (ui.busy && waited < 8000) { await sleep(60); waited += 60; }
  const res = act(G, seat, a);
  const msg = { to: d.cid, k: res.k, p: res.p, ok: res.ok ? 1 : 0, n: Date.now() };
  if (!res.ok) { Net.broadcast(encodeState(G, { msg })); return; }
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
    if (ch.joined && ch.joined.length) Net.broadcast(encodeState(G));
  } else {
    const hostHere = Net.lobby().some(p => p.host);
    if (!hostHere && !ui.hostGone) { ui.hostGone = true; say(esc(tx('host_gone'))); }
    if (hostHere && ui.hostGone) { ui.hostGone = false; say(esc(tx('host_back'))); }
  }
  render();
};
Net.handlers.error = () => { if (G && G.mode === 'online') { say(esc(tx('online_lost'))); render(); } };
setInterval(() => { if (G && G.mode === 'online' && Net.role === 'host' && !ui.busy) Net.broadcast(encodeState(G)); }, 6000);
setInterval(() => { if (Net.role === 'client' && (!G || G.mode !== 'online')) Net.hello(); }, 8000);

/* ---------- online: guest side ---------- */
let stateQ = Promise.resolve();
Net.handlers.state = data => { stateQ = stateQ.then(() => applyRemote(data)).catch(() => {}); };
async function applyRemote(data) {
  if (Net.role !== 'client') return;
  const prev = G && G.mode === 'online' && data && G.id === String(data.gid) ? G : null;
  const ng = decodeState(data, prev);
  if (!ng) return;
  const fresh = !prev;
  ui.mySeat = ng.players.findIndex(p => p.cid === Net.cid);
  if (fresh) { G = ng; ui.evSeen = G.evN; ui.sel.clear(); ui.orders = {}; ui.home = false; if (['lobby', 'online', 'round', 'connecting'].includes(ui.sheet)) hideSheet(); }
  else {
    const roundChanged = prev.round !== ng.round;
    G = ng; ui.busy = true; await processEvents(); ui.busy = false;
    if (roundChanged) { ui.orders = {}; if (ui.sheet === 'round') hideSheet(); }
  }
  const msg = data.msg;
  if (msg && msg.to === Net.cid && Number(msg.n) > ui.msgSeen) {
    ui.msgSeen = Number(msg.n); ui.pending = false; clearTimeout(ui.pendTimer);
    if (!msg.ok) Sfx.play('error');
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
    ui.orders[viewSeat()] = order; S.sort = 'custom'; saveSettings(); Sfx.play('tick'); render();
  } else if (!cancel) tapCard(d.id);
}
window.addEventListener('pointerup', e => endPointer(e, false));
window.addEventListener('pointercancel', e => endPointer(e, true));
$('hand').addEventListener('keydown', e => { const el = e.target.closest('.card'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tapCard(+el.dataset.id); } });
function tapCard(id) {
  if (!handVisible() || !G || G.roundOver) return;
  ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id);
  if (ui.newIds) ui.newIds.delete(id);
  Sfx.play('tick'); render();
  const el = $('hand').querySelector(`.card[data-id="${id}"]`); if (el && document.activeElement && document.activeElement.closest && document.activeElement.closest('#hand')) el.focus();
}
const selIds = () => [...ui.sel];
function meldSelected() {
  const idl = selIds(), cs = idl.map(C);
  const opts = analyze(cs) ? jokerOptions(cs) : [];
  if (opts.length > 1) { const labels = jokerChoiceLabels(cs, {}, opts); return showChoice(tx('joker_choose'), opts.map((o, k) => [labels[k], () => doLocal({ type: 'meld', ids: idl, jv: o })])); }
  doLocal({ type: 'meld', ids: idl });
}
function tapMeld(i) {
  if (!canAct() || G.phase !== 'play' || !ui.sel.size) return;
  if (!me().opened) { Sfx.play('error'); say(esc(tx('err_notopen'))); return; }
  const m = G.table[i], cs = selIds().map(C), idl = selIds();
  const fits = canAttach(m, cs), keep = me().hand.length - cs.length >= 1;
  const sw = cs.length === 1 ? trySwap(m, cs[0]) : null;
  const attachGo = () => {
    const base = m.jv || jvOf(analyze(m.cards)), all = m.cards.concat(cs), opts = jokerOptions(all, base);
    if (opts.length > 1) { const labels = jokerChoiceLabels(all, base, opts); return showChoice(tx('joker_choose'), opts.map((o, k) => [labels[k], () => doLocal({ type: 'attach', m: i, ids: idl, jv: o })])); }
    doLocal({ type: 'attach', m: i, ids: idl });
  };
  if (fits && keep && sw) return showChoice(tx('attach_or_swap'), [[tx('attach'), attachGo], [tx('take_joker'), () => doLocal({ type: 'swap', m: i, id: cs[0].id })]]);
  if (sw) return doLocal({ type: 'swap', m: i, id: cs[0].id });
  if (fits && keep) return attachGo();
  Sfx.play('error'); say(esc(tx(fits ? 'err_keep1' : 'err_nofit')));
}
function onTable(e) {
  const s = e.target.closest('[data-s]'), m = e.target.closest('[data-m]');
  if (s && canAct()) return doLocal({ type: 'unstage', i: +s.dataset.s });
  if (m) tapMeld(+m.dataset.m);
}
$('table').addEventListener('click', onTable);
$('table').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTable(e); } });
$('stock').addEventListener('click', () => { if (canAct() && G.phase === 'draw') doLocal({ type: 'draw' }); });
$('disc').addEventListener('click', () => {
  if (!canAct()) return;
  if (G.phase === 'draw') return doLocal({ type: 'take' });
  if (ui.sel.size === 1) doLocal({ type: 'discard', id: selIds()[0] });
});
$('msg').addEventListener('click', () => { if (G) showLog(); });
$('coach').addEventListener('click', e => {
  if (!e.target.closest('[data-a="coachshow"]')) return;
  const adv = coachAdvice(); if (!adv || !adv.show) return;
  ui.sel = new Set(adv.show); render();
});
$('actions').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'draw') doLocal({ type: 'draw' });
  else if (a === 'take') doLocal({ type: 'take' });
  else if (a === 'meld') meldSelected();
  else if (a === 'open') doLocal({ type: 'open' });
  else if (a === 'undo') doLocal({ type: 'unstage' });
  else if (a === 'putback') doLocal({ type: 'putback' });
  else if (a === 'discard') doLocal({ type: 'discard', id: selIds()[0] });
  else if (a === 'hint') hint();
  else if (a === 'sort') { const order = ['suit', 'rank', 'custom']; S.sort = order[(order.indexOf(S.sort) + 1) % 3]; saveSettings(); render(); }
  else if (a === 'results') showRoundEnd();
  else if (a === 'handoff') showHandoff();
  else if (a === 'replace') { const p = G.players[G.cur]; if (p.kind === 'remote') { p.kind = 'cpu'; p.wasRemote = true; p.level = 'normal'; addLog(G, 'log_cpu_takes', { who: G.cur }); pump(); } }
});
function hint() {
  const p = me(); ui.sel.clear();
  const took = G.took && G.tookUnopened && inHand(p, G.took) ? G.took : null;
  const b = bestCombo(p.hand, p.opened ? 'cards' : 'points', { must: took, max: p.hand.length - 1 });
  if (b.melds.length) {
    b.melds[0].forEach(c => ui.sel.add(c.id));
    say(esc(p.opened ? t('hint_meld') : t(b.points + stagedPoints(G) >= OPEN_MIN ? 'hint_open_yes' : 'hint_open_no', { pts: b.points + stagedPoints(G) })));
  } else if (p.opened) {
    const c = p.hand.length > 1 && p.hand.find(x => playable(G, x));
    if (c) { ui.sel.add(c.id); say(esc(tx('hint_fits'))); } else say(esc(tx('hint_none_open')));
  } else say(esc(tx('hint_none')));
  render();
}

// header
$('bMenu').addEventListener('click', () => { Sfx.unlock(); showHome(); });
$('bRules').addEventListener('click', () => { ui.home = false; showRules(); });
$('bSet').addEventListener('click', () => { ui.home = false; showSettings(); });
$('bLog').addEventListener('click', () => { if (G) showLog(); });
$('bSound').addEventListener('click', () => { S.sound = !S.sound; Sfx.on = S.sound; Sfx.unlock(); saveSettings(); renderHeader(); Sfx.play('tick'); });

// sheets
$('sheet').addEventListener('click', async e => {
  Sfx.unlock();
  const sv = e.target.closest('[data-set]');
  if (sv) {
    const k = sv.dataset.set, raw = sv.dataset.v;
    S[k] = ['nOpp', 'limit', 'hsN', 'hsCpu', 'onCpu'].includes(k) ? +raw : raw;
    saveSettings(); Sfx.play('tick');
    if (k === 'lang') { I18N.lang = S.lang; ui.coachCache = null; }
    if (k === 'skin') ui.coachCache = null;
    ({ cpu: showCpuSetup, hotseat: showHotseatSetup, settings: showSettings, lobby: showLobby }[ui.sheet] || (() => {}))();
    render();
    return;
  }
  const c = e.target.closest('[data-c]');
  if (c) { const fn = ui.choice && ui.choice[+c.dataset.c]; hideSheet(); if (fn) fn(); return; }
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'close') { hideSheet(); ui.home = false; if (G && G.roundOver && ui.sheet == null) render(); }
  else if (a === 'home') showHome();
  else if (a === 'cpu') showCpuSetup();
  else if (a === 'hotseat') showHotseatSetup();
  else if (a === 'online') showOnline();
  else if (a === 'daily') showDaily();
  else if (a === 'board') showBoardOnly();
  else if (a === 'stats') { ui.confirmReset = false; showStats(); }
  else if (a === 'settings') showSettings();
  else if (a === 'rules') showRules();
  else if (a === 'startcpu') { await leaveIfOnline(); startCpu(); }
  else if (a === 'starthot') { await leaveIfOnline(); startHotseat(); }
  else if (a === 'startdaily') { await leaveIfOnline(); startDaily(); }
  else if (a === 'resume') resumeSaved();
  else if (a === 'next') nextRoundGo();
  else if (a === 'reveal') { ui.view = G.cur; ui.revealed = true; ui.sel.clear(); ui.newIds = new Set(); hideSheet(); ui.turnKey = null; onTurnStart(); }
  else if (a === 'host') hostGame();
  else if (a === 'join') joinGame();
  else if (a === 'hoststart') hostStart();
  else if (a === 'leave') leaveOnline();
  else if (a === 'copycode') { try { await navigator.clipboard.writeText(Net.short(Net.code)); b.textContent = t('copied'); } catch (err) { b.textContent = t('copy_fail'); } }
  else if (a === 'copylink') { try { await navigator.clipboard.writeText(Net.inviteLink()); b.textContent = t('copied'); } catch (err) { const i = $('inviteLink'); if (i) i.select(); b.textContent = t('copy_fail'); } }
  else if (a === 'sharelink') { try { await navigator.share({ title: 'Scala 40', text: t('share_text'), url: Net.inviteLink() }); } catch (err) {} }
  else if (a === 'resetstats') { if (ui.confirmReset) { ST = blankStats(); saveStats(); ui.confirmReset = false; } else ui.confirmReset = true; showStats(); }
});
async function leaveIfOnline() { if (Net.nr) await Net.leave(); }
$('sheet').addEventListener('change', e => {
  const tg = e.target.closest('[data-tog]');
  if (tg) {
    const k = tg.dataset.tog; S[k] = tg.checked; saveSettings();
    if (k === 'sound') { Sfx.on = S.sound; Sfx.unlock(); }
    ui.coachCache = null; render(); Sfx.play('tick');
  }
});
$('sheet').addEventListener('input', e => {
  const n = e.target.closest('[data-name]');
  if (n) { S.hsNames[+n.dataset.name] = n.value.slice(0, 16); saveSettings(); }
  if (e.target.matches('[data-set-name]')) { S.name = e.target.value.slice(0, 16); saveSettings(); }
  if (e.target.id === 'codeIn') e.target.classList.remove('bad');
});
$('sheet').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'codeIn') joinGame(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ov').hidden && ['log', 'rules', 'settings', 'choice'].includes(ui.sheet)) hideSheet(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G && isAuthority() && !G.over) saveGame(); });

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
ST = Object.assign(blankStats(), (Store.ls('stats') || {}).v || {}); DAILY = (Store.ls('daily') || {}).v || {};
(async () => {
  await Promise.all([Store.init(), Net.init()]);
  const [stats, daily, saved] = await Promise.all([Store.get('stats'), Store.get('daily'), Store.get('save')]);
  ST = Object.assign(blankStats(), stats || {}); DAILY = daily || {};
  if (saved && deserializeGame(saved.g)) ui.saved = saved;
  if (!S.name) { const n = await Store.myName(); if (n) { S.name = n.slice(0, 16); saveSettings(); } }
  if (ui.sheet === 'home') showHome();
})();
function checkInvite() {
  const m = location.hash.match(/join=([A-Za-z0-9-]+)/), code = m && Net.cleanCode(m[1]);
  if (!code || Net.nr || ui.joining) return;
  // Reloaded mid-game with a name already set: go straight back in.
  if (S.name && (() => { try { return sessionStorage.getItem('s40_code') === code; } catch (e) { return false; } })()) { joinGame(code); return; }
  showJoinInvite(code);
}
checkInvite();
window.addEventListener('hashchange', checkInvite);
window.__s40 = { get G() { return G; }, ui, S, render, Net, Store };
}
