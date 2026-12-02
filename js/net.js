'use strict';
/* Online play, peer to peer (WebRTC through PeerJS). No game server of our own:
   - The host's browser runs the game (and the computer players). It registers a
     public id derived from the game code on the free PeerJS broker.
   - Guests open the invite link, find the host by that id and connect directly.
     They send actions and receive the table state.
   The broker only introduces browsers to each other; the cards travel directly
   between players (or through a relay server when a network blocks direct links). */
const Net = {
  peer: null, nr: null, role: null, code: null, name: '', peers: [], hostPeer: null, handlers: {},
  conns: new Map(), hostConn: null, lastHost: 0, timer: null, token: null, connecting: false, lastTry: 0,
  cid: (() => {
    let c = null;
    try { c = sessionStorage.getItem('s40_cid'); } catch (e) {}
    if (!c) { c = 'c' + Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem('s40_cid', c); } catch (e) {} }
    return c;
  })(),
  async init() { return this.available(); },
  available() { return typeof window.Peer === 'function'; },
  // Accepts "abcde", "scala-abcde" or a whole invite link.
  cleanCode(s) {
    s = String(s || '').trim();
    const m = s.match(/[#?&]join=([A-Za-z0-9-]+)/); if (m) s = m[1];
    s = s.toLowerCase().replace(/\s+/g, '');
    if (s && !s.startsWith('scala-')) s = 'scala-' + s;
    return /^scala-[a-z0-9]{3,12}$/.test(s) ? s : null;
  },
  newCode() { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return 'scala-' + s; },
  short(code) { return String(code || '').replace(/^scala-/, ''); },
  // Each game has its own room names on the broker, so codes never clash between games.
  peerPrefix: 'scala40-tessa-',
  peerId(code) { return this.peerPrefix + this.short(code); },
  inviteLink(code) {
    const u = new URL(location.href); u.search = ''; u.hash = 'join=' + this.short(code || this.code);
    return u.href;
  },

  /* ---------- connection set-up ---------- */
  openPeer(id) {
    return new Promise((res, rej) => {
      const p = new window.Peer(id || undefined, { debug: 0 });
      let done = false;
      const end = (ok, e) => { if (done) return; done = true; clearTimeout(to); if (ok) res(p); else { try { p.destroy(); } catch (x) {} rej(e); } };
      const to = setTimeout(() => end(false, new Error('timeout')), 15000);
      p.on('open', () => end(true));
      p.on('error', e => end(false, e));
    });
  },
  async enter(code, role, name) {
    await this.leave();
    const token = this.token = {};
    this.code = code; this.role = role; this.name = String(name || '').slice(0, 16);
    let peer = null;
    try {
      if (role === 'host') {
        let err = null;
        // A host who just reloaded the page may have to wait a moment for the old id to be released.
        for (let i = 0; i < 6 && !peer; i++) {
          try { peer = await this.openPeer(this.peerId(code)); }
          catch (e) { err = e; if (e && e.type === 'unavailable-id' && i < 5) await new Promise(r => setTimeout(r, 2500)); else break; }
          if (this.token !== token) { if (peer) peer.destroy(); throw new Error('cancelled'); }
        }
        if (!peer) throw err || new Error('open failed');
        this.peer = peer;
        peer.on('connection', conn => this.accept(conn));
      } else {
        peer = await this.openPeer(null);
        if (this.token !== token) { peer.destroy(); throw new Error('cancelled'); }
        this.peer = peer;
        await this.connectHost();
      }
    } catch (e) {
      if (this.token === token) { if (this.peer) { try { this.peer.destroy(); } catch (x) {} } this.peer = null; this.role = null; this.code = null; }
      throw e;
    }
    this.nr = true;
    peer.on('disconnected', () => {   // lost the broker (not the players): get back on it
      setTimeout(() => { if (this.peer === peer && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) {} } }, 2000);
    });
    peer.on('error', e => { if (this.peer === peer && e && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type) && this.handlers.error) this.handlers.error(e); });
    this.timer = setInterval(() => this.tick(), 3000);
    if (role === 'host') this.hostPeers([this.cid], []);
  },
  async leave() {
    this.token = null;
    clearInterval(this.timer); this.timer = null;
    this.conns.forEach(r => { try { r.conn.close(); } catch (e) {} }); this.conns.clear();
    if (this.hostConn) { try { this.hostConn.close(); } catch (e) {} }
    if (this.peer) { try { this.peer.destroy(); } catch (e) {} }
    this.peer = null; this.hostConn = null; this.nr = null; this.role = null; this.peers = []; this.hostPeer = null;
  },
  tick() {
    const now = Date.now();
    if (this.role === 'host') {
      // Drop guests that have gone silent (closed laptop, lost signal...).
      this.conns.forEach(r => { if (now - r.last > 20000) { try { r.conn.close(); } catch (e) {} this.dropGuest(r); } });
      this.conns.forEach(r => { if (r.cid) this.sendTo(r, { t: 'ping' }); });
    } else if (this.role === 'client') {
      if (this.hostConn) {
        this.sendHost({ t: 'ping' });
        if (now - this.lastHost > 20000) { const c = this.hostConn; this.hostConn = null; try { c.close(); } catch (e) {} this.hostLost(); }
      } else if (!this.connecting && now - this.lastTry > 4000 && this.peer && !this.peer.destroyed) {
        this.connectHost().catch(() => {});
      }
    }
  },

  /* ---------- guest side ---------- */
  connectHost() {
    const peer = this.peer;
    this.connecting = true; this.lastTry = Date.now();
    return new Promise((res, rej) => {
      const conn = peer.connect(this.peerId(this.code), { reliable: true, serialization: 'json' });
      let done = false;
      const end = (ok, e) => {
        if (done) return; done = true; clearTimeout(to); peer.off('error', onErr); this.connecting = false;
        if (ok) res(conn); else { try { conn.close(); } catch (x) {} rej(e); }
      };
      const onErr = e => { if (e && e.type === 'peer-unavailable') end(false, e); };
      const to = setTimeout(() => end(false, new Error('timeout')), 15000);
      peer.on('error', onErr);
      conn.on('open', () => {
        if (this.peer !== peer) return end(false, new Error('cancelled'));
        this.hostConn = conn; this.hostPeer = conn.peer; this.lastHost = Date.now();
        conn.send({ t: 'pres', n: this.name, cid: this.cid });
        this.hello();
        end(true);
      });
      conn.on('data', d => { if (this.hostConn === conn) this.fromHost(d); });
      conn.on('close', () => { if (this.hostConn === conn) { this.hostConn = null; this.hostLost(); } });
      conn.on('error', () => {});
    });
  },
  fromHost(d) {
    this.lastHost = Date.now();
    if (!d || typeof d !== 'object') return;
    if (d.t === 'state') { if (this.handlers.state) this.handlers.state(d.d); }
    else if (d.t === 'peers' && Array.isArray(d.list)) {
      const before = new Set(this.lobby().map(p => p.cid));
      this.peers = d.list.slice(0, 12).filter(p => p && typeof p.cid === 'string').map(p => ({ kind: 'viewer', peer: p.cid, presence: { n: String(p.n || '').slice(0, 16), cid: p.cid.slice(0, 40), h: p.h ? 1 : 0 } }));
      const joined = this.lobby().filter(p => !before.has(p.cid)).map(p => p.cid);
      if (this.handlers.peers) this.handlers.peers({ peers: this.peers, joined, left: [] });
    }
  },
  hostLost() {
    this.peers = this.peers.filter(p => !(p.presence && p.presence.h));
    if (this.handlers.peers) this.handlers.peers({ peers: this.peers, joined: [], left: [this.hostPeer] });
  },
  sendHost(msg) {
    const c = this.hostConn;
    if (!c || !c.open) return false;
    try { c.send(msg); return true; } catch (e) { return false; }
  },
  hello() { this.sendHost({ t: 'hello', n: this.name }); },
  send(a) { return Promise.resolve(this.sendHost({ t: 'act', a })); },

  /* ---------- host side ---------- */
  accept(conn) {
    const rec = { conn, cid: null, n: '', last: Date.now() };
    conn.on('open', () => {
      if (this.conns.size >= 10) { try { conn.close(); } catch (e) {} return; }
      rec.last = Date.now(); this.conns.set(conn.connectionId, rec);
    });
    conn.on('data', d => this.fromGuest(rec, d));
    conn.on('close', () => this.dropGuest(rec));
    conn.on('error', () => this.dropGuest(rec));
  },
  dropGuest(rec) {
    if (!this.conns.has(rec.conn.connectionId)) return;
    this.conns.delete(rec.conn.connectionId);
    if (rec.cid && ![...this.conns.values()].some(r => r.cid === rec.cid)) this.hostPeers([], [rec.cid]);
  },
  fromGuest(rec, d) {
    rec.last = Date.now();
    if (!d || typeof d !== 'object' || this.role !== 'host') return;
    if (d.t === 'pres') {
      const cid = typeof d.cid === 'string' && /^[a-z0-9]{4,40}$/i.test(d.cid) ? d.cid : null;
      if (!cid || cid === this.cid) { try { rec.conn.close(); } catch (e) {} return; }
      // Same player connecting again (page reload): forget the old link.
      this.conns.forEach(r => { if (r !== rec && r.cid === cid) { this.conns.delete(r.conn.connectionId); try { r.conn.close(); } catch (e) {} } });
      const isNew = !rec.cid;
      rec.cid = cid; rec.n = String(d.n || '').slice(0, 16);
      this.hostPeers(isNew ? [cid] : [], []);
      return;
    }
    if (!rec.cid) return;
    const m = { data: { cid: rec.cid, n: rec.n }, peer: rec.conn.peer };
    if (d.t === 'hello') { if (this.handlers.hello) this.handlers.hello(m); }
    else if (d.t === 'act') { m.data.a = d.a; if (this.handlers.act) this.handlers.act(m); }
  },
  hostPeers(joined, left) {
    const list = [{ n: this.name, cid: this.cid, h: 1 }];
    this.conns.forEach(r => { if (r.cid) list.push({ n: r.n, cid: r.cid, h: 0 }); });
    this.peers = list.map(p => ({ kind: 'viewer', peer: p.cid, presence: p }));
    this.conns.forEach(r => { if (r.cid) this.sendTo(r, { t: 'peers', list }); });
    if (this.handlers.peers) this.handlers.peers({ peers: this.peers, joined, left });
  },
  sendTo(rec, msg) { try { if (rec.conn.open) rec.conn.send(msg); } catch (e) {} },
  // Each guest gets the table with only their own cards visible (others become a card count).
  broadcast(data) {
    if (this.role !== 'host') return;
    this.conns.forEach(r => {
      if (!r.cid) return;
      const d = Object.assign({}, data, { P: (data.P || []).map(p => p.c === r.cid ? p : Object.assign({}, p, { h: Array.isArray(p.h) ? p.h.length : 0 })) });
      this.sendTo(r, { t: 'state', d });
    });
  },

  // People in the game room (display data only).
  lobby() {
    const seen = new Set(), out = [];
    for (const p of this.peers) {
      if (p.kind !== 'viewer') continue;
      const pr = p.presence || {};
      const cid = typeof pr.cid === 'string' ? pr.cid.slice(0, 40) : null;
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      out.push({ cid, peer: p.peer, name: String(pr.n || '').slice(0, 16) || '?', host: pr.h === 1, me: cid === this.cid, guest: false });
    }
    return out.sort((a, b) => b.host - a.host);
  }
};

/* Compact wire format for the table state. */
function encodeState(G, extra) {
  const I = a => a.map(c => c.id);
  const s = {
    v: 3, gid: G.id, code: G.code, round: G.round, dealer: G.dealer, cur: G.cur, phase: G.phase,
    took: G.took ? G.took.id : null, tu: G.tookUnopened ? 1 : 0, ro: G.roundOver ? 1 : 0, over: G.over ? 1 : 0, limit: G.limit,
    rules: G.rules, turns: G.turns,
    P: G.players.map(p => ({ n: p.name, k: p.kind, l: p.level, h: I(p.hand), o: p.opened ? 1 : 0, s: p.score, x: p.out ? 1 : 0, c: p.cid })),
    S: G.stock.length, DN: G.discard.length, D: I(G.discard.slice(-12)),
    T: G.table.map(m => [m.owner].concat(I(m.cards))), TJ: G.table.map(m => m.jv || {}), St: G.staged.map(I), SJ: G.stagedJv || [],
    ev: G.ev.slice(-10), lg: G.log.slice(-10), res: G.result
  };
  Object.assign(s, extra || {});
  let j = JSON.stringify(s);
  while (j.length > 60000 && s.lg.length) { s.lg.shift(); j = JSON.stringify(s); }
  while (j.length > 60000 && s.ev.length > 2) { s.ev.shift(); j = JSON.stringify(s); }
  return s;
}
function cleanJv(o) {
  const out = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o).slice(0, 4)) { const id = +k, v = o[k]; if (Number.isInteger(id) && id >= 104 && id <= 107 && Number.isInteger(v) && v >= 0 && v <= 14) out[id] = v; }
  return out;
}
// Rebuild a read-only mirror of the game from what the host sent. Untrusted: validate shapes.
function decodeState(s, prev) {
  const okId = x => Number.isInteger(x) && x >= 0 && x < 108;
  const L = a => (Array.isArray(a) ? a : []).filter(okId).slice(0, 108).map(C);
  const num = (x, d) => Number.isFinite(+x) ? +x : d;
  if (!s || s.v !== 3 || !Array.isArray(s.P) || !s.P.length || s.P.length > 4) return null;
  const G = {
    v: 2, id: String(s.gid || ''), mode: 'online', code: s.code, round: num(s.round, 1), dealer: num(s.dealer, 0),
    cur: Math.min(s.P.length - 1, Math.max(0, num(s.cur, 0) | 0)), phase: s.phase === 'play' ? 'play' : 'draw',
    took: okId(s.took) ? C(s.took) : null, tookUnopened: !!s.tu, roundOver: !!s.ro, over: !!s.over, limit: num(s.limit, 101),
    rules: { noPlayDiscard: !!(s.rules && s.rules.noPlayDiscard) }, turns: Array.isArray(s.turns) ? s.turns.map(x => num(x, 0)) : [],
    players: s.P.map(p => ({ name: String(p.n || '?').slice(0, 16), kind: ['human', 'remote', 'cpu'].includes(p.k) ? p.k : 'remote', level: ['easy', 'normal', 'hard'].includes(p.l) ? p.l : 'normal', hand: typeof p.h === "number" ? new Array(Math.max(0, Math.min(30, p.h | 0))).fill(null) : L(p.h), opened: !!p.o, score: num(p.s, 0), out: !!p.x, cid: typeof p.c === 'string' ? p.c : null })),
    stock: new Array(Math.max(0, Math.min(108, num(s.S, 0) | 0))).fill(null),
    discard: [], table: (Array.isArray(s.T) ? s.T : []).map((m, i) => ({ owner: num(m[0], 0) | 0, cards: L(Array.isArray(m) ? m.slice(1) : []), jv: cleanJv(s.TJ && s.TJ[i]) })).filter(m => m.cards.length),
    staged: (Array.isArray(s.St) ? s.St : []).map(L), stagedJv: (Array.isArray(s.St) ? s.St : []).map((_, i) => cleanJv(s.SJ && s.SJ[i])), picked: [], rng: null, daily: null,
    ev: Array.isArray(s.ev) ? s.ev.filter(e => e && typeof e.t === 'string' && Number.isInteger(e.n)) : [],
    log: prev ? prev.log.slice() : [], logN: 0, evN: 0, result: s.res && typeof s.res === 'object' ? s.res : null
  };
  const D = L(s.D), dn = Math.max(D.length, Math.min(108, num(s.DN, D.length) | 0));
  G.discard = new Array(dn - D.length).fill(null).concat(D);
  const seen = new Set(G.log.map(e => e.n));
  (Array.isArray(s.lg) ? s.lg : []).forEach(e => { if (e && Number.isInteger(e.n) && typeof e.k === 'string' && !seen.has(e.n)) G.log.push({ n: e.n, r: num(e.r, 0), k: e.k, p: e.p && typeof e.p === 'object' ? e.p : {} }); });
  G.log.sort((a, b) => a.n - b.n); if (G.log.length > 300) G.log.splice(0, G.log.length - 300);
  G.logN = G.log.length ? G.log[G.log.length - 1].n : 0;
  G.evN = G.ev.length ? G.ev[G.ev.length - 1].n : 0;
  return G;
}
