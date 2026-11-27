'use strict';
/* =========================================================
   Scala 40 — rules engine, actions and computer players.
   Pure game logic: no DOM. Shared by every mode.
   ========================================================= */
const SUIT_SYM = ['♠', '♥', '♦', '♣'];
const OPEN_MIN = 40;
const MAX_PLAYERS = 4;
const isJ = c => !!c && c.r === 0;
const RL = r => r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
const cardName = c => !c ? '?' : isJ(c) ? 'Joker' : RL(c.r) + SUIT_SYM[c.s];
const penalty = c => c.r === 0 ? 25 : c.r === 1 ? 11 : c.r >= 11 ? 10 : c.r;
const posVal = p => p === 1 ? 1 : p === 14 ? 11 : p >= 11 ? 10 : p;
const setVal = r => r === 1 ? 11 : r >= 11 ? 10 : r;

function makeDeck() {
  let id = 0; const d = [];
  for (let k = 0; k < 2; k++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push(Object.freeze({ id: id++, r, s }));
  for (let j = 0; j < 4; j++) d.push(Object.freeze({ id: id++, r: 0, s: -1 }));
  return d;
}
const CARDS = makeDeck();               // canonical cards: CARDS[id]
const C = id => CARDS[id];

/* ---------- randomness (seedable, serialisable) ---------- */
function rand(G) {
  if (!G || G.rng == null) return Math.random();
  let t = (G.rng = (G.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(a, G) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function combos(arr, k) {
  const out = [];
  (function rec(i, cur) {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let x = i; x < arr.length; x++) { cur.push(arr[x]); rec(x + 1, cur); cur.pop(); }
  })(0, []);
  return out;
}

/* ---------- meld validation ----------
   jv (optional) fixes what each joker stands for: {jokerId: position} in a run
   (1..14, 14 = high ace) or {jokerId: suit} in a set. Unfixed jokers get the default. */
const jvHas = (jv, j) => !!jv && jv[j.id] != null;
function setInfo(nat, jk, jv) {
  const r = nat[0].r, natS = new Set(nat.map(c => c.s));
  const missing = [0, 1, 2, 3].filter(x => !natS.has(x));
  const used = new Set(), sOf = {};
  for (const j of jk) if (jvHas(jv, j)) {
    const s = +jv[j.id];
    if (missing.indexOf(s) < 0 || used.has(s)) return null;
    used.add(s); sOf[j.id] = s;
  }
  const rest = missing.filter(x => !used.has(x));
  jk.filter(j => !jvHas(jv, j)).forEach((j, i) => { sOf[j.id] = rest[i]; });
  return { r, sOf, rest };
}
function runArrangements(nat, jk, jv) {
  const s = nat[0].s;
  if (!nat.every(c => c.s === s)) return [];
  const aces = nat.filter(c => c.r === 1), others = nat.filter(c => c.r !== 1);
  if (aces.length > 2) return [];
  const opts = aces.length === 0 ? [[]] : aces.length === 1 ? [[1], [14]] : [[1, 14]];
  const out = [];
  for (const av of opts) {
    const items = others.map(c => ({ c, v: c.r })).concat(aces.map((c, i) => ({ c, v: av[i] })));
    items.sort((a, b) => a.v - b.v);
    let dup = false; for (let i = 1; i < items.length; i++) if (items[i].v === items[i - 1].v) dup = true;
    if (dup) continue;
    const mn = items[0].v, mx = items[items.length - 1].v;
    const gaps = mx - mn + 1 - items.length; if (gaps > jk.length) continue;
    const extra = jk.length - gaps;
    for (let hi = extra; hi >= 0; hi--) {
      const lo = extra - hi;
      if (mx + hi > 14 || mn - lo < 1) continue;
      const natPos = new Set(items.map(x => x.v)), slots = [];
      for (let p = mn - lo; p <= mx + hi; p++) if (!natPos.has(p)) slots.push(p);
      const map = {}, used = new Set(); let ok = true;
      for (const j of jk) if (jvHas(jv, j)) { const v = +jv[j.id]; if (slots.indexOf(v) < 0 || used.has(v)) { ok = false; break; } used.add(v); map[v] = j; }
      if (!ok) continue;
      const rest = slots.filter(v => !used.has(v));
      jk.filter(j => !jvHas(jv, j)).forEach((j, i) => { map[rest[i]] = j; });
      const order = []; let ii = 0, pts = 0;
      for (let p = mn - lo; p <= mx + hi; p++) {
        if (ii < items.length && items[ii].v === p) order.push(items[ii++]); else order.push({ c: map[p], v: p });
        pts += posVal(p);
      }
      out.push({ type: 'run', suit: s, order, points: pts });
    }
  }
  return out;
}
function analyze(cards, jv) {
  const n = cards.length; if (n < 3) return null;
  const nat = cards.filter(c => !isJ(c)), jk = cards.filter(isJ);
  if (nat.length <= jk.length) return null;
  if (nat.every(c => c.r === nat[0].r)) {
    if (n > 4) return null;
    if (new Set(nat.map(c => c.s)).size !== nat.length) return null;
    const si = setInfo(nat, jk, jv); if (!si) return null;
    const order = nat.slice().sort((a, b) => a.s - b.s).map(c => ({ c, v: si.r, s: c.s })).concat(jk.map(c => ({ c, v: si.r, s: si.sOf[c.id] })));
    return { type: 'set', rank: si.r, order, points: setVal(si.r) * n };
  }
  if (n > 14) return null;
  let best = null;
  for (const a of runArrangements(nat, jk, jv)) if (!best || a.points > best.points) best = a;
  return best;
}
// What each joker stands for, so it stays fixed on the table.
function jvOf(a) {
  const jv = {};
  if (a) a.order.forEach(o => { if (isJ(o.c)) jv[o.c.id] = a.type === 'set' ? o.s : o.v; });
  return jv;
}
// Distinct choices for jokers not yet fixed (only when there is a real choice).
function jokerOptions(cards, jv) {
  const free = cards.filter(c => isJ(c) && !jvHas(jv, c));
  if (!free.length) return [];
  const nat = cards.filter(c => !isJ(c)), jk = cards.filter(isJ);
  if (nat.length <= jk.length) return [];
  const out = [], seen = new Set();
  const add = o => { const k = JSON.stringify(o); if (!seen.has(k)) { seen.add(k); out.push(o); } };
  if (nat.every(c => c.r === nat[0].r)) {
    const a = analyze(cards, jv); if (!a) return [];
    const si = setInfo(nat, jk, jv);
    if (free.length === 1) si.rest.forEach(s => add({ [free[0].id]: s }));
    return out.filter(o => analyze(cards, Object.assign({}, jv, o)));
  }
  for (const a of runArrangements(nat, jk, jv)) {
    const o = {}; a.order.forEach(x => { if (isJ(x.c) && !jvHas(jv, x.c)) o[x.c.id] = x.v; }); add(o);
  }
  return out;
}
// The real card a joker stands for (for display): {r, s}
function jokerStandsFor(a, o) { return a.type === 'set' ? { r: a.rank, s: o.s } : { r: o.v === 14 ? 1 : o.v, s: a.suit }; }
function trySwap(meld, card) {
  if (!card || isJ(card)) return null;
  const a = analyze(meld.cards, meld.jv); if (!a) return null;
  for (const o of a.order) {
    if (!isJ(o.c)) continue;
    const want = jokerStandsFor(a, o);
    if (card.r === want.r && card.s === want.s) {
      const nc = meld.cards.filter(c => c !== o.c).concat([card]);
      const jv = Object.assign({}, meld.jv || {}); delete jv[o.c.id];
      const b = analyze(nc, jv);
      if (b) return { cards: nc, joker: o.c, jv: jvOf(b) };
    }
  }
  return null;
}
// Jokers already on the table keep the card they stand for (move them only by swapping).
function canAttach(meld, cards, jvNew) {
  const fixed = meld.jv || jvOf(analyze(meld.cards));
  return analyze(meld.cards.concat(cards), Object.assign({}, fixed, jvNew || {}));
}

/* ---------- finding melds in a hand ---------- */
function findCandidates(hand) {
  const nat = hand.filter(c => !isJ(c)); const J = hand.length - nat.length; const out = [];
  const byR = {};
  nat.forEach(c => { byR[c.r] = byR[c.r] || {}; byR[c.r][c.s] = byR[c.r][c.s] || c; });
  for (const r in byR) {
    const U = Object.values(byR[r]);
    combos(U, 3).forEach(x => out.push({ cards: x, j: 0 }));
    if (U.length === 4) out.push({ cards: U, j: 0 });
    if (J) combos(U, 2).forEach(x => out.push({ cards: x, j: 1 }));
    if (J && U.length >= 3) combos(U, 3).forEach(x => out.push({ cards: x, j: 1 }));
  }
  for (let s = 0; s < 4; s++) {
    const m = {};
    nat.filter(c => c.s === s).forEach(c => {
      if (c.r === 1) { m[1] = m[1] || c; m[14] = m[14] || c; } else m[c.r] = m[c.r] || c;
    });
    for (let a = 1; a <= 12; a++) {
      for (let b = a + 2; b <= 14; b++) {
        if (a === 1 && b === 14) break;
        const cs = []; let g = 0;
        for (let p = a; p <= b; p++) { if (m[p]) cs.push(m[p]); else g++; }
        if (g > 1) break;
        if (g === 0) out.push({ cards: cs, j: 0 });
        else if (J && cs.length >= 2) out.push({ cards: cs, j: 1 });
      }
    }
  }
  return out;
}
// mode 'points' (opening) or 'cards' (after opening); opts.must = card that must be used; opts.max = most cards to use
function bestCombo(hand, mode, opts = {}) {
  const must = opts.must || null, max = opts.max ?? Infinity;
  const jk = hand.filter(isJ).sort((a, b) => (must && b.id === must.id) - (must && a.id === must.id));
  const mustJ = must && isJ(must);
  const cands = findCandidates(hand).map(c => {
    const a = analyze(c.cards.concat(jk.slice(0, c.j)));
    return a ? { ...c, points: a.points } : null;
  }).filter(Boolean).sort((x, y) => y.points - x.points);
  const score = (p, c) => mode === 'points' ? p * 100 + c : c * 1000 + p;
  let best = { list: [], points: 0, count: 0 }, nodes = 0;
  const used = new Set();
  const hasMust = (list, jUsed) => !must || (mustJ ? jUsed > 0 : list.some(c => c.cards.some(x => x.id === must.id)));
  (function dfs(i, list, pts, cnt, jUsed) {
    if (++nodes > 25000) return;
    if (hasMust(list, jUsed) && score(pts, cnt) > score(best.points, best.count)) best = { list: list.slice(), points: pts, count: cnt };
    for (let k = i; k < cands.length; k++) {
      const c = cands[k];
      if (c.j + jUsed > jk.length) continue;
      if (cnt + c.cards.length + c.j > max) continue;
      if (c.cards.some(x => used.has(x.id))) continue;
      c.cards.forEach(x => used.add(x.id)); list.push(c);
      dfs(k + 1, list, pts + c.points, cnt + c.cards.length + c.j, jUsed + c.j);
      list.pop(); c.cards.forEach(x => used.delete(x.id));
    }
  })(0, [], 0, 0, 0);
  let ji = 0;
  best.melds = best.list.map(c => c.cards.concat(jk.slice(ji, ji += c.j)));
  return best;
}

/* ---------- game state ---------- */
function newGame(o) {
  const G = {
    v: 2, id: Math.random().toString(36).slice(2, 10), mode: o.mode || 'cpu',
    players: o.players.slice(0, MAX_PLAYERS).map(p => ({ name: p.name, kind: p.kind, level: p.level || 'normal', cid: p.cid || null, hand: [], opened: false, score: 0, out: false })),
    round: 0, limit: o.limit || 101, rules: { noPlayDiscard: !!(o.rules && o.rules.noPlayDiscard) },
    rng: o.seed == null ? null : (o.seed >>> 0), daily: o.daily || null, code: o.code || null,
    stock: [], discard: [], table: [], staged: [], stagedJv: [], took: null, tookUnopened: false,
    phase: 'draw', cur: 0, roundOver: false, over: false, result: null,
    log: [], logN: 0, ev: [], evN: 0, turns: [], picked: []
  };
  G.dealer = o.dealer != null ? o.dealer : Math.floor(rand(G) * G.players.length);
  return G;
}
function pushEv(G, e) { e.n = ++G.evN; G.ev.push(e); if (G.ev.length > 40) G.ev.splice(0, G.ev.length - 40); return e; }
function addLog(G, k, p) { G.log.push({ n: ++G.logN, r: G.round, k, p: p || {} }); if (G.log.length > 300) G.log.splice(0, G.log.length - 300); }
const ids = a => a.map(c => c.id);
function removeCards(p, cards) { const s = new Set(cards.map(c => c.id)); p.hand = p.hand.filter(c => !s.has(c.id)); }
function inHand(p, c) { return !!c && p.hand.some(x => x.id === c.id); }
function handCards(p, idList) {
  if (!Array.isArray(idList) || !idList.length || new Set(idList).size !== idList.length) return null;
  const out = idList.map(i => p.hand.find(c => c.id === i));
  return out.every(Boolean) ? out : null;
}
function refill(G) {
  if (G.discard.length < 2) return;
  const top = G.discard.pop(); G.stock = shuffle(G.discard, G); G.discard = [top];
  addLog(G, 'log_reshuffle', {});
}
function drawFromStock(G, p) {
  if (!G.stock.length) refill(G);
  const c = G.stock.pop(); if (c) p.hand.push(c); return c || null;
}
function nextIdx(G, i) {
  const n = G.players.length;
  for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (!G.players[j].out) return j; }
  return i;
}
function stagedPoints(G) { return G.staged.reduce((s, m, i) => s + ((analyze(m, (G.stagedJv || [])[i]) || {}).points || 0), 0); }
function beginTurn(G) { G.phase = 'draw'; G.took = null; G.tookUnopened = false; G.staged = []; G.stagedJv = []; G.turns[G.cur] = (G.turns[G.cur] || 0) + 1; }
function dealRound(G) {
  G.stock = shuffle(CARDS.slice(), G); G.discard = []; G.table = []; G.staged = []; G.stagedJv = []; G.took = null; G.tookUnopened = false; G.result = null;
  G.players.forEach(p => { p.hand = []; p.opened = false; });
  G.turns = G.players.map(() => 0); G.picked = G.players.map(() => []);
  for (let k = 0; k < 13; k++) G.players.forEach(p => { if (!p.out) p.hand.push(G.stock.pop()); });
  G.discard.push(G.stock.pop());
  G.round++; G.roundOver = false;
  G.cur = nextIdx(G, G.dealer);
  addLog(G, 'log_round', { n: G.round });
  pushEv(G, { t: 'deal' });
  beginTurn(G);
}
function nextRound(G) { G.dealer = nextIdx(G, G.dealer); dealRound(G); }
function isHumanSeat(p) { return p.kind === 'human' || p.kind === 'remote'; }
function endRound(G, w) {
  const rows = [];
  G.players.forEach((p, i) => {
    if (p.out) return;
    const pen = i === w ? 0 : p.hand.reduce((s, c) => s + penalty(c), 0);
    p.score += pen;
    rows.push({ i, pen, hand: ids(p.hand), opened: p.opened });
  });
  rows.forEach(r => { const p = G.players[r.i]; if (p.score >= G.limit) { p.out = true; r.out = true; } r.total = p.score; });
  G.roundOver = true;
  const alive = G.players.map((p, i) => i).filter(i => !G.players[i].out);
  const humansAlive = alive.filter(i => isHumanSeat(G.players[i]));
  const over = G.mode === 'daily' || alive.length <= 1 || humansAlive.length === 0;
  let champ = w;
  if (over && G.mode !== 'daily') {
    const pool = alive.length ? alive : G.players.map((p, i) => i);
    champ = pool.reduce((a, b) => G.players[a].score <= G.players[b].score ? a : b);
  }
  G.over = over;
  G.result = { w, rows, over, champ, turns: G.turns[w] || 0 };
  addLog(G, 'log_close', { who: w });
  if (over && G.mode !== 'daily') addLog(G, 'log_gameover', { who: champ });
  pushEv(G, { t: 'end', w });
}

/* ---------- actions (the only way players change the game) ---------- */
const ACTIONS = ['draw', 'take', 'putback', 'meld', 'unstage', 'open', 'attach', 'swap', 'discard'];
function act(G, pi, a) {
  const p = G.players[pi];
  const fail = (k, pr) => ({ ok: false, k, p: pr || {} });
  if (!p || !a || ACTIONS.indexOf(a.type) < 0) return fail('err_bad');
  if (G.roundOver) return fail('err_round');
  if (G.cur !== pi) return fail('err_turn');
  if (a.type === 'draw') {
    if (G.phase !== 'draw') return fail('err_phase');
    const c = drawFromStock(G, p); if (!c) return fail('err_empty');
    G.phase = 'play'; pushEv(G, { t: 'draw', p: pi, c: c.id }); addLog(G, 'log_draw', { who: pi });
    return { ok: true, k: 'msg_drew', p: { c: c.id } };
  }
  if (a.type === 'take') {
    if (G.phase !== 'draw' || !G.discard.length) return fail('err_phase');
    const c = G.discard.pop(); p.hand.push(c); G.took = c; G.tookUnopened = !p.opened; G.phase = 'play';
    G.picked[pi].push(c.id);
    pushEv(G, { t: 'take', p: pi, c: c.id }); addLog(G, 'log_take', { who: pi, c: c.id });
    return { ok: true, k: p.opened ? 'msg_took_open' : 'msg_took_closed', p: { c: c.id } };
  }
  if (G.phase !== 'play') return fail('err_drawfirst');
  if (a.type === 'putback') {
    if (!G.took || !inHand(p, G.took) || !G.tookUnopened) return fail('err_bad');
    const c = G.took; removeCards(p, [c]); G.discard.push(c); G.took = null; G.tookUnopened = false;
    G.picked[pi] = G.picked[pi].filter(x => x !== c.id);
    pushEv(G, { t: 'putback', p: pi, c: c.id });
    const d = drawFromStock(G, p);
    if (d) pushEv(G, { t: 'draw', p: pi, c: d.id });
    addLog(G, 'log_putback', { who: pi, c: c.id });
    return { ok: true, k: 'msg_putback', p: { c: d ? d.id : c.id } };
  }
  if (a.type === 'meld') {
    const cs = handCards(p, a.ids); if (!cs) return fail('err_bad');
    const an = analyze(cs, a.jv); if (!an) return fail('err_invalid');
    if (p.hand.length - cs.length < 1) return fail('err_keep1');
    if (p.opened) {
      removeCards(p, cs); G.table.push({ cards: cs, owner: pi, jv: jvOf(an) });
      pushEv(G, { t: 'meld', p: pi, cs: ids(cs), m: G.table.length - 1 });
      addLog(G, 'log_meld', { who: pi, cs: ids(an.order.map(o => o.c)), pts: an.points });
      return { ok: true, k: 'msg_melded', p: { pts: an.points } };
    }
    removeCards(p, cs); G.staged.push(cs); G.stagedJv.push(jvOf(an));
    pushEv(G, { t: 'stage', p: pi, cs: ids(cs) });
    const pts = stagedPoints(G);
    return { ok: true, k: pts >= OPEN_MIN ? 'msg_stage_ready' : 'msg_stage', p: { pts } };
  }
  if (a.type === 'unstage') {
    if (!G.staged.length) return fail('err_bad');
    const i = a.i == null ? null : a.i | 0;
    if (i != null && !G.staged[i]) return fail('err_bad');
    const list = i == null ? G.staged : [G.staged[i]];
    list.forEach(m => p.hand.push(...m));
    G.staged = i == null ? [] : G.staged.filter((_, k) => k !== i);
    G.stagedJv = i == null ? [] : (G.stagedJv || []).filter((_, k) => k !== i);
    return { ok: true, k: 'msg_unstaged', p: {} };
  }
  if (a.type === 'open') {
    if (p.opened || !G.staged.length) return fail('err_bad');
    const pts = stagedPoints(G);
    if (pts < OPEN_MIN) return fail('err_open40', { pts });
    if (G.took && G.tookUnopened && !G.staged.some(m => m.some(c => c.id === G.took.id))) return fail('err_open_took', { c: G.took.id });
    G.staged.forEach((m, i) => { G.table.push({ cards: m, owner: pi, jv: (G.stagedJv || [])[i] || jvOf(analyze(m)) }); pushEv(G, { t: 'meld', p: pi, cs: ids(m), m: G.table.length - 1, st: 1 }); });
    G.staged = []; G.stagedJv = []; p.opened = true;
    pushEv(G, { t: 'open', p: pi, pts }); addLog(G, 'log_open', { who: pi, pts });
    return { ok: true, k: 'msg_opened', p: { pts } };
  }
  if (a.type === 'attach') {
    if (!p.opened) return fail('err_notopen');
    const m = G.table[a.m | 0]; if (!m) return fail('err_bad');
    const cs = handCards(p, a.ids); if (!cs) return fail('err_bad');
    const b = canAttach(m, cs, a.jv);
    if (!b) return fail('err_nofit');
    if (p.hand.length - cs.length < 1) return fail('err_keep1');
    m.cards = m.cards.concat(cs); m.jv = jvOf(b); removeCards(p, cs);
    pushEv(G, { t: 'attach', p: pi, cs: ids(cs), m: a.m | 0 }); addLog(G, 'log_attach', { who: pi, cs: ids(cs) });
    return { ok: true, k: 'msg_attached', p: {} };
  }
  if (a.type === 'swap') {
    if (!p.opened) return fail('err_notopen');
    const m = G.table[a.m | 0]; if (!m) return fail('err_bad');
    const cs = handCards(p, [a.id]); if (!cs) return fail('err_bad');
    const sw = trySwap(m, cs[0]); if (!sw) return fail('err_nofit');
    m.cards = sw.cards; m.jv = sw.jv; removeCards(p, cs); p.hand.push(sw.joker);
    pushEv(G, { t: 'swap', p: pi, c: cs[0].id, j: sw.joker.id, m: a.m | 0 }); addLog(G, 'log_swap', { who: pi, c: cs[0].id });
    return { ok: true, k: 'msg_swap', p: {} };
  }
  if (a.type === 'discard') {
    const cs = handCards(p, [a.id]); if (!cs) return fail('err_bad');
    const c = cs[0];
    if (G.staged.length) return fail('err_staged');
    if (G.took && inHand(p, G.took)) {
      if (c.id === G.took.id) return fail('err_disc_took', { c: G.took.id });
      if (G.tookUnopened) return fail('err_use_took', { c: G.took.id });
    }
    if (blockedDiscard(G, p, c)) return fail('err_playable', { c: c.id });
    removeCards(p, [c]); G.discard.push(c);
    pushEv(G, { t: 'discard', p: pi, c: c.id }); addLog(G, 'log_discard', { who: pi, c: c.id });
    if (!p.hand.length) { endRound(G, pi); return { ok: true, k: 'msg_closed', p: {}, end: true }; }
    G.cur = nextIdx(G, pi); beginTurn(G);
    return { ok: true, k: '', p: {}, next: true };
  }
  return fail('err_bad');
}
// House rule: an opened player may not throw away a card that fits on the table (unless it is their last card,
// or every card they hold fits somewhere).
function playable(G, c) { return G.table.some(m => canAttach(m, [c])); }
function blockedDiscard(G, p, c) {
  if (!G.rules.noPlayDiscard || !p.opened || p.hand.length <= 1) return false;
  if (!playable(G, c)) return false;
  return !p.hand.every(x => playable(G, x));
}

/* ---------- computer players ---------- */
function seenCounts(G, p) {
  const m = {};
  const add = c => { if (c && !isJ(c)) { const k = c.r + '_' + c.s; m[k] = (m[k] || 0) + 1; } };
  G.table.forEach(t => t.cards.forEach(add)); G.discard.forEach(add); p.hand.forEach(add);
  return (r, s) => { if (r === 14) r = 1; if (r < 1 || r > 13) return 2; return m[r + '_' + s] || 0; };
}
function keepScore(c, hand, seen) {
  let s = 0;
  const avail = (r, sv) => seen ? Math.max(0, 2 - seen(r, sv)) : 2;
  for (const o of hand) {
    if (o === c || isJ(o)) continue;
    if (o.r === c.r && o.s !== c.s) {
      let a = 0; for (let sv = 0; sv < 4; sv++) if (sv !== c.s && sv !== o.s) a += avail(c.r, sv);
      s += seen ? 3 * Math.min(1, a / 2) : 3;
    }
    if (o.s === c.s && o.r !== c.r) {
      const pairs = [[c.r, o.r]]; if (c.r === 1 || o.r === 1) pairs.push([c.r === 1 ? 14 : c.r, o.r === 1 ? 14 : o.r]);
      let best = 0;
      for (const [x, y] of pairs) {
        const d = Math.abs(x - y), lo = Math.min(x, y), hi = Math.max(x, y);
        if (d === 1) { const a = avail(lo - 1, c.s) * (lo > 1) + avail(hi + 1, c.s) * (hi < 14); best = Math.max(best, seen ? 3 * Math.min(1, a / 2) : 3); }
        else if (d === 2) { const a = avail(lo + 1, c.s); best = Math.max(best, seen ? 1.5 * Math.min(1, a / 2) : 1.5); }
      }
      s += best;
    }
  }
  return s - penalty(c) * 0.12;
}
function dangerFor(G, pi, c) {
  const nx = nextIdx(G, pi); if (nx === pi) return 0;
  const q = G.players[nx]; let d = 0;
  if (q.opened && playable(G, c)) d += 3;
  for (const id of G.picked[nx] || []) {
    const x = C(id); if (isJ(x)) continue;
    if (x.r === c.r && x.s !== c.s) d += 1.5;
    if (x.s === c.s && Math.abs(x.r - c.r) <= 2 && x.r !== c.r) d += 1.5;
  }
  return d;
}
function discardScore(G, pi, c, level) {
  const p = G.players[pi];
  if (level === 'hard') {
    const threat = G.players.some((q, i) => i !== pi && !q.out && q.hand.length <= 3);
    return keepScore(c, p.hand, seenCounts(G, p)) + dangerFor(G, pi, c) - (threat ? penalty(c) * 0.35 : 0);
  }
  return keepScore(c, p.hand);
}
function aiWantsDiscard(G, p, top) {
  if (!top) return false;
  const h = p.hand.concat([top]), max = h.length - 1;
  if (p.opened) {
    if (G.table.some(m => canAttach(m, [top]))) return true;
    return bestCombo(h, 'cards', { must: top, max }).melds.length > 0;
  }
  return bestCombo(h, 'points', { must: top, max }).points >= OPEN_MIN;
}
function aiDecideTake(G, pi) {
  const p = G.players[pi], top = G.discard[G.discard.length - 1];
  if (!top) return false;
  if (p.level === 'easy' && p.opened && Math.random() < 0.5) return false;
  return aiWantsDiscard(G, p, top);
}
function aiShouldHold(G, pi) {
  const p = G.players[pi];
  const minOpp = Math.min(...G.players.map((q, i) => i === pi || q.out ? 99 : q.hand.length));
  if (minOpp <= 6) return false;
  const b = bestCombo(p.hand, 'cards', { max: p.hand.length - 1 });
  return b.count < p.hand.length - 1 && p.hand.reduce((s, c) => s + penalty(c), 0) < 70;
}
function aiPlay(G, pi) {
  const p = G.players[pi], lvl = p.level;
  const took = G.took && inHand(p, G.took) ? G.took : null;
  const room = () => p.hand.length - 1;
  const meldAll = melds => melds.forEach(m => act(G, pi, { type: 'meld', ids: ids(m) }));
  if (!p.opened) {
    const b = bestCombo(p.hand, 'points', { must: took, max: room() });
    if (b.points < OPEN_MIN) return;
    meldAll(b.melds);
    if (!act(G, pi, { type: 'open' }).ok) { act(G, pi, { type: 'unstage' }); return; }
  } else if (took) {
    const mi = room() >= 1 ? G.table.findIndex(m => canAttach(m, [took])) : -1;
    if (mi >= 0) act(G, pi, { type: 'attach', m: mi, ids: [took.id] });
    else meldAll(bestCombo(p.hand, 'cards', { must: took, max: room() }).melds);
  }
  if (lvl !== 'easy') {
    let changed = true;
    while (changed) {
      changed = false;
      for (const c of p.hand.filter(x => !isJ(x))) {
        const mi = G.table.findIndex(m => trySwap(m, c));
        if (mi >= 0 && act(G, pi, { type: 'swap', m: mi, id: c.id }).ok) { changed = true; break; }
      }
    }
  }
  if (!(lvl === 'hard' && aiShouldHold(G, pi))) meldAll(bestCombo(p.hand, 'cards', { max: room() }).melds);
  let changed = true;
  while (changed && room() >= 1) {
    changed = false;
    for (const c of p.hand) {
      if (isJ(c) && p.hand.length > 3) continue;
      if (lvl === 'easy' && Math.random() < 0.35) continue;
      const mi = G.table.findIndex(m => canAttach(m, [c]));
      if (mi >= 0 && act(G, pi, { type: 'attach', m: mi, ids: [c.id] }).ok) { changed = true; break; }
    }
  }
}
function aiChooseDiscard(G, pi) {
  const p = G.players[pi], lvl = p.level;
  const notTook = x => !(G.took && x.id === G.took.id);
  let c = p.hand.filter(x => !isJ(x) && notTook(x));
  if (!c.length) c = p.hand.filter(notTook);
  if (!c.length) c = p.hand.slice();
  const allowed = c.filter(x => !blockedDiscard(G, p, x));
  if (allowed.length) c = allowed;
  const scored = c.map(x => ({ x, s: discardScore(G, pi, x, lvl) })).sort((a, b) => a.s - b.s);
  if (lvl === 'easy') return scored[Math.floor(Math.random() * Math.min(4, scored.length))].x;
  return scored[0].x;
}
// One whole computer turn, split in three steps so the UI can animate between them.
function aiStepDraw(G, pi) { return act(G, pi, { type: aiDecideTake(G, pi) ? 'take' : 'draw' }); }
function aiStepPlay(G, pi) { aiPlay(G, pi); }
function aiStepDiscard(G, pi) {
  const p = G.players[pi];
  if (G.staged.length) act(G, pi, { type: 'unstage' });
  if (G.took && G.tookUnopened && inHand(p, G.took)) act(G, pi, { type: 'putback' }); // safety net: never break the pick-up rule
  let r = act(G, pi, { type: 'discard', id: aiChooseDiscard(G, pi).id });
  if (!r.ok) { // fall back to any legal discard
    for (const c of p.hand.slice()) { r = act(G, pi, { type: 'discard', id: c.id }); if (r.ok) break; }
  }
  return r;
}

/* ---------- save / load ---------- */
function serializeGame(G) {
  return JSON.stringify(Object.assign({}, G, {
    players: G.players.map(p => Object.assign({}, p, { hand: ids(p.hand) })),
    stock: ids(G.stock), discard: ids(G.discard),
    table: G.table.map(m => ({ cards: ids(m.cards), owner: m.owner, jv: m.jv || {} })),
    staged: G.staged.map(ids), took: G.took ? G.took.id : null, ev: [], log: G.log.slice(-120)
  }));
}
function deserializeGame(s) {
  try {
    const o = typeof s === 'string' ? JSON.parse(s) : s;
    if (!o || o.v !== 2) return null;
    const L = a => a.map(C);
    o.players.forEach(p => { p.hand = L(p.hand); });
    o.stock = L(o.stock); o.discard = L(o.discard);
    o.table = o.table.map(m => ({ cards: L(m.cards), owner: m.owner, jv: m.jv || {} }));
    o.staged = o.staged.map(L); o.stagedJv = o.stagedJv || o.staged.map(() => ({})); o.took = o.took == null ? null : C(o.took); o.ev = [];
    const all = o.stock.length + o.discard.length + o.table.reduce((a, m) => a + m.cards.length, 0) + o.staged.reduce((a, m) => a + m.length, 0) + o.players.reduce((a, p) => a + p.hand.length, 0);
    const uniq = new Set([].concat(ids(o.stock), ids(o.discard), ...o.table.map(m => ids(m.cards)), ...o.staged.map(ids), ...o.players.map(p => ids(p.hand))));
    if (all !== 108 || uniq.size !== 108) return null;
    return o;
  } catch (e) { return null; }
}

if (typeof module !== 'undefined') module.exports = { jokerOptions, jvOf, jokerStandsFor, SUIT_SYM, OPEN_MIN, CARDS, C, isJ, RL, cardName, penalty, analyze, trySwap, canAttach, bestCombo, findCandidates, newGame, dealRound, nextRound, act, aiStepDraw, aiStepPlay, aiStepDiscard, aiChooseDiscard, keepScore, seenCounts, dangerFor, discardScore, aiWantsDiscard, serializeGame, deserializeGame, hashStr, nextIdx, stagedPoints, playable, blockedDiscard, inHand, endRound, isHumanSeat };
