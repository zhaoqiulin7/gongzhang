/* 领域层命令行自检：node tools/check.js */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const store = {};
const sandbox = {
  console,
  window: {},
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  },
  navigator: { vibrate() {} },
  document: { readyState: 'complete', addEventListener() {} },
  setTimeout, clearTimeout,
  Date, Math, JSON, parseInt, parseFloat, String, Number, Object, Array, RegExp
};
sandbox.window.localStorage = sandbox.localStorage;
sandbox.window.navigator = sandbox.navigator;
vm.createContext(sandbox);
for (const f of ['seed-settlement.js', 'util.js', 'seed.js', 'db.js', 'store.js', 'domain.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', f), 'utf8'), sandbox, { filename: f });
}
const GZ = sandbox.window.GZ;
const D = GZ.domain;
const fmt = c => (c / 100).toFixed(2);
console.log('today', GZ.store.today());
console.log('available', fmt(D.available()));
console.log('month', D.monthSummary('2025-05'));
console.log('lastEnd', fmt(D.lastMonthEnd('2025-05')));
console.log('projects');
GZ.store.get().projects.forEach(p => {
  const x = D.projectPnl(p.id);
  console.log(' ', p.id, p.name, p.status, 'contract', fmt(x.contract), 'in', fmt(x.income), 'out', fmt(x.expense), 'gross', fmt(x.gross), 'margin', x.margin == null ? '-' : (x.margin * 100).toFixed(1));
});
console.log('accounts');
D.accountRows().forEach(a => console.log(' ', a.id, a.name, fmt(a.balance), a.closed_at ? 'closed' : ''));
console.log('todos', D.todos().length);
D.todos().forEach(t => console.log(' ', t.key, t.badge, t.title, fmt(t.amount), t.due));
console.log('unsettled', D.unsettledTotals());
console.log('recon', D.reconTotals());
console.log('settlement', (() => { const s = D.settlementView(GZ.store.stl('st1')); return { paid: fmt(s.paid), unpaid: fmt(s.unpaid), lines: s.lineCount, zones: s.zoneCount }; })());
console.log('node views', D.projectNodeViews('pj1').map(n => [n.seq, n.name, fmt(n.received), fmt(n.unreceived), n.paid, n.overdue]));
