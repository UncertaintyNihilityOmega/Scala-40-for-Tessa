'use strict';
/* Persistence: the artifact database (per person, follows you across devices) with a
   localStorage copy on this device as fallback. Daily leaderboard lives in shared docs. */
const Store = {
  db: null, user: null, uid: null, busy: {}, next: {},
  withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); },
  async init() {
    try {
      const c = window.claude;
      if (!c || typeof c.use !== 'function') return false;
      const [db, user] = await Promise.all([c.use('db').catch(() => null), c.use('user').catch(() => null)]);
      this.user = user;
      if (db && user) { const id = await user.id(); if (id) { this.db = db; this.uid = id; } }
    } catch (e) { this.db = null; }
    return !!this.db;
  },
  ls(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem('s40_' + k));
      if (v === null) localStorage.removeItem('s40_' + k); else localStorage.setItem('s40_' + k, JSON.stringify(v));
    } catch (e) { return null; }
  },
  ref(k) { return this.db.doc('data/users/' + this.uid + '/' + k); },
  // Values are stored as {at, v}; the newer of the two copies wins.
  async get(k) {
    let local = this.ls(k);
    if (this.db) {
      try {
        const s = await this.withTimeout(this.ref(k).get(), 8000);
        if (s.exists) { const d = s.data(); if (d && (!local || (d.at || 0) > (local.at || 0))) local = { at: d.at, v: d.v, del: d.del }; }
      } catch (e) { /* offline: use the local copy */ }
    }
    return local && !local.del ? local.v : null;
  },
  set(k, v) {
    const obj = v == null ? { at: Date.now(), del: true, v: null } : { at: Date.now(), v };
    this.ls(k, v == null ? null : obj);
    if (!this.db) return;
    if (this.busy[k]) { this.next[k] = obj; return; }
    const write = async o => {
      this.busy[k] = true;
      try { await this.ref(k).set(o); } catch (e) { /* keep local copy */ }
      const n = this.next[k]; this.next[k] = null; this.busy[k] = false;
      if (n) write(n);
    };
    write(obj);
  },
  async dailySubmit(date, turns) {
    if (!this.db) return false;
    try {
      const ref = this.db.doc('daily/' + this.uid);
      const s = await this.withTimeout(ref.get(), 8000);
      const entry = { [date]: { t: turns, at: Date.now() } };
      if (s.exists) await ref.update({ d: entry }); else await ref.set({ d: entry });
      return true;
    } catch (e) { return false; }
  },
  async dailyBoard(date) {
    if (!this.db) return null;
    try {
      const snap = await this.withTimeout(this.db.collection('daily').limit(300).get(), 9000);
      const rows = [];
      snap.docs.forEach(d => {
        const o = d.data() || {}, e = o.d && o.d[date];
        if (e && typeof e.t === 'number' && e.t >= 0 && e.t < 1000) rows.push({ uid: d.id, t: e.t, at: +e.at || 0 });
      });
      rows.sort((a, b) => (a.t === 0) - (b.t === 0) || a.t - b.t || a.at - b.at);
      let names = {};
      try { if (this.user && rows.length) names = await this.user.profiles(rows.map(r => r.uid)); } catch (e) { names = {}; }
      rows.forEach(r => { const p = names[r.uid]; r.name = (p && p.name) || ''; r.me = r.uid === this.uid; });
      return rows;
    } catch (e) { return null; }
  },
  async myName() {
    try { if (this.user && this.user.me) { const p = await this.user.me(); return (p && p.name ? String(p.name).split(' ')[0] : ''); } } catch (e) {}
    return '';
  }
};
