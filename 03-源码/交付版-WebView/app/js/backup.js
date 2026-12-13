/* 工账 · 备份清单与导入校验（无 DOM 依赖，可在 Node 单测）
   build：生成 v2 manifest（版本 / schema / 行数 / 字节数 / 校验和）
   validate：五级校验——容器格式 → 版本 → 校验和 → 结构 → 引用与金额；失败抛出可展示的中文错误。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var B = GZ.backup = GZ.backup || {};

  /* 备份白名单：必须与 store.js 的 COLLECTIONS 一一对应（历史上漏过 trades，
     GZ-RB-028 一并补齐并加 budgets；backup.test 有完整性断言防再次分叉）。 */
  var LISTS = ['txns', 'memos', 'projects', 'nodes', 'budgets', 'processes', 'costTemplates',
    'parties', 'categories', 'accounts', 'trades',
    'settlements', 'settlementLines', 'priceBooks', 'priceItems', 'snapshots', 'trash',
    'exports', 'templates', 'audit'];
  var REQUIRED = ['txns', 'projects', 'accounts', 'parties', 'categories'];

  function utf8Bytes(s) {
    try { return unescape(encodeURIComponent(s)).length; } catch (e) { return s.length * 2; }
  }
  function live(list) {
    return (list || []).filter(function (x) { return x && !x.deleted_at; });
  }
  function fail(msg) { throw new Error(msg); }

  B.rowCounts = function (db) {
    return {
      txns: live(db.txns).length,
      memos: live(db.memos || []).length,
      projects: live(db.projects).length,
      parties: (db.parties || []).length,
      accounts: (db.accounts || []).length,
      settlements: (db.settlements || []).length,
      settlement_lines: (db.settlementLines || []).length,
      price_items: (db.priceItems || []).length,
      budgets: (db.budgets || []).length,
      processes: (db.processes || []).length,
      cost_templates: (db.costTemplates || []).length
    };
  };

  B.build = function (db, appVersion, attachmentMap) {
    var payload;
    var keys = attachmentMap ? Object.keys(attachmentMap) : [];
    if (keys.length) {
      var clone = JSON.parse(JSON.stringify(db));
      clone._attachments = attachmentMap;
      payload = JSON.stringify(clone);
    } else {
      payload = JSON.stringify(db);
    }
    return {
      manifest: {
        format: 'gongzhang.backup', container: 'gzj', version: 4,
        schema_version: (db.meta && db.meta.schema_version) || 4,
        app_version: appVersion || GZ.VERSION,
        created_at: new Date().toISOString(), device: '工账 WebView',
        row_counts: B.rowCounts(db), bytes: utf8Bytes(payload),
        attachment_count: keys.length,
        checksum: GZ.hashStr(payload)
      },
      payload: payload
    };
  };

  /* 导入前摘出附件映射（file: 路径 → base64），并校验引用是否都有内容 */
  B.takeAttachments = function (data) {
    var map = data && data._attachments;
    if (data) delete data._attachments;
    if (!map || typeof map !== 'object') return {};
    var out = {};
    Object.keys(map).forEach(function (k) {
      if (typeof map[k] === 'string' && map[k]) out[k] = map[k];
    });
    return out;
  };

  /* 把备份里的附件重新落盘，返回旧引用→新引用的映射；saveFn 由调用方注入（原生桥） */
  B.remapAttachments = function (data, map, saveFn) {
    var remap = {}, failed = 0;
    Object.keys(map || {}).forEach(function (oldRef) {
      var ext = String(oldRef.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
      var ref = saveFn(map[oldRef], ext);
      if (ref) remap[oldRef] = ref; else failed++;
    });
    live(data.txns).forEach(function (t) {
      /* GZ-RB-018 多图：数组与兼容字段一起改写 */
      if (Array.isArray(t.attachments)) {
        t.attachments.forEach(function (a) { if (a && remap[a.ref]) a.ref = remap[a.ref]; });
      }
      if (t.attachment && remap[t.attachment]) t.attachment = remap[t.attachment];
      if (Array.isArray(t.attachments) && t.attachments[0]) t.attachment = t.attachments[0].ref;
    });
    return { restored: Object.keys(remap).length, failed: failed };
  };

  B.validate = function (obj) {
    if (!obj || typeof obj !== 'object') fail('不是有效的备份文件');
    var m = obj.manifest && typeof obj.manifest === 'object' ? obj.manifest : {};
    if (m.format && m.format !== 'gongzhang.backup') fail('不是工账生成的备份文件');
    var ver = m.version || 1;
    if (ver > 4) fail('备份来自更新版本（v' + ver + '），请升级 App 后再导入');

    var payload = obj.payload;
    if (payload == null) fail('备份缺少账本数据');
    var text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (m.checksum && GZ.hashStr(text) !== m.checksum) fail('备份校验失败：文件已损坏或被修改');

    var data;
    try { data = typeof payload === 'string' ? JSON.parse(payload) : payload; } catch (e) { fail('账本数据无法解析'); }
    if (!data || typeof data !== 'object') fail('账本数据无法解析');

    REQUIRED.forEach(function (k) {
      if (!Array.isArray(data[k])) fail('备份结构不完整：缺少 ' + k);
    });
    if (m.row_counts && typeof m.row_counts.txns === 'number' && ver >= 2) {
      var n = live(data.txns).length;
      if (n !== m.row_counts.txns) fail('流水条数与备份清单不一致（' + n + ' / ' + m.row_counts.txns + '）');
    }

    var ids = {};
    function index(list, bucket) {
      ids[bucket] = {};
      (list || []).forEach(function (x) { if (x && x.id != null) ids[bucket][String(x.id)] = 1; });
    }
    index(data.categories, 'cat');
    index(data.projects, 'proj');
    index(data.accounts, 'acct');
    index(data.parties, 'party');
    index(data.settlements, 'stl');
    index(data.txns, 'txn');
    index(data.memos, 'memo');

    var badRef = 0, badRow = 0;
    live(data.txns).forEach(function (t) {
      if (!ids.cat[String(t.category_id)]) badRef++;
      if (!ids.acct[String(t.account_id)]) badRef++;
      if (t.project_id != null && !ids.proj[String(t.project_id)]) badRef++;
      if (t.party_id != null && !ids.party[String(t.party_id)]) badRef++;
      if (t.settlement_id != null && !ids.stl[String(t.settlement_id)]) badRef++;
      var amt = t.amount_cents;
      if (typeof amt !== 'number' || !isFinite(amt) || amt < 0 || Math.floor(amt) !== amt) badRow++;
      if (!GZ.isRealDate(t.occurred_on)) badRow++;
      if (t.due_on != null && !GZ.isRealDate(t.due_on)) badRow++;
      if (t.settled_on != null && !GZ.isRealDate(t.settled_on)) badRow++;
    });
    live(data.memos || []).forEach(function (m) {
      if (!m || !m.id) badRow++;
      if (m.project_id != null && !ids.proj[String(m.project_id)]) badRef++;
      if (m.txn_id != null && !ids.txn[String(m.txn_id)]) badRef++;
      if (m.remind_ms != null && (typeof m.remind_ms !== 'number' || !isFinite(m.remind_ms))) badRow++;
    });
    if (badRef) fail('有 ' + badRef + ' 条流水或记事引用了不存在的分类 / 项目 / 账户 / 账目，已取消导入');
    if (badRow) fail('有 ' + badRow + ' 条流水的金额或日期不合法，已取消导入');

    return data;
  };

  B.normalize = function (data) {
    LISTS.forEach(function (k) {
      if (!Array.isArray(data[k])) data[k] = [];
    });
    var base = GZ.seed && GZ.seed.build ? GZ.seed.build() : {};
    ['meta', 'settings', 'cloud', 'profile', 'team'].forEach(function (k) {
      if (!data[k] || typeof data[k] !== 'object') data[k] = base[k] || {};
    });
    /* 兜底 5（而不是当前 9）：缺 schema_version 说明是很老的备份，
       应让 store.migrate 的 v5→v9 迁移链完整跑一遍补齐字段，不能直接跳过。 */
    if (data.meta && !data.meta.schema_version) data.meta.schema_version = 5;
    return data;
  };
})(typeof window !== 'undefined' ? window : globalThis);
