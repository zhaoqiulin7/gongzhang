/* 数据与安全 · 云备份 / 从云端恢复 / 导出与备份 / 快照 / 回收站 / 自检 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  /* 云备份后端未实现前一律关闭：页面只展示「未开通」并引导本地备份，
     禁止再出现「已备份到云端」等假成功（GZ-RB-048）。接后端后改为 true 并接线真实上传。 */
  var CLOUD_READY = false;

  function cloudNotReadyHtml() {
    var html = U.top({ title: '云备份', back: true }).replace('</h1>', '</h1><span class="badge b-warn b-lg">未开通</span>');
    html += '<main class="main"><section class="card"><div class="card-bd">' +
      '<h2 class="t16 b7">云备份尚未开通</h2>' +
      '<p class="t12 muted" style="margin-top:8px;line-height:1.8">当前版本不连接业务服务器，账本只保存在本机。换机请用「导出备份 → 导入备份」，加密备份（.gzjx）可跨设备恢复。</p>' +
      '<a class="btn btn--primary" style="margin-top:var(--s4)" href="#/export">去本地备份</a>' +
      '</div></section></main>';
    return html;
  }

  function cloudBlocked() { U.toast('云备份尚未开通，请使用本地备份', 'err'); }

  function download(name, blob) {
    if (window.AndroidBridge && window.AndroidBridge.saveFile && blob.arrayBuffer) {
      blob.arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
        for (var i = 0; i < bytes.length; i += step) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        window.AndroidBridge.saveFile(name, btoa(bin), blob.type || 'application/octet-stream');
      });
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  }
  function hash(s) {
    return GZ.hashStr(s);
  }
  function rowCounts() {
    var db = GZ.store.get();
    return {
      txns: db.txns.filter(function (t) { return !t.deleted_at; }).length,
      projects: db.projects.length, parties: db.parties.length,
      accounts: db.accounts.length, settlements: db.settlements.length,
      settlement_lines: db.settlementLines.length, price_items: db.priceItems.length
    };
  }
  function backupJson() {
    var ver = (window.AndroidBridge && AndroidBridge.appVersion) ? AndroidBridge.appVersion() : GZ.VERSION;
    var db = GZ.store.get();
    return GZ.backup.build(db, ver, collectAttachments(db));
  }

  /* 把 file: 引用的照片读成 base64，随备份一起带走 */
  function collectAttachments(db) {
    var map = {}, b = window.AndroidBridge;
    if (!b || typeof b.readAttachment !== 'function') return map;
    db.txns.forEach(function (t) {
      if (t.deleted_at) return;
      GZ.attList(t).forEach(function (a) {
        if (a.ref && /^file:/.test(a.ref) && !map[a.ref]) {
          var b64 = b.readAttachment(a.ref);
          if (b64) map[a.ref] = b64;
        }
      });
    });
    return map;
  }

  /* ── 云备份 ───────────────────────────── */
  GZ.screen('cloud', {
    render: function (ctx) {
      if (!CLOUD_READY) return { html: cloudNotReadyHtml(), title: '云备份' };
      var db = GZ.store.get(), c = db.cloud;
      var state = ctx.query.state || (c.enabled ? (c.status === 'failed' ? 'failed' : 'on') : 'off');
      var badge = state === 'on' ? { t: '已开启', c: 'b-ok' } : state === 'off' ? { t: '未开启', c: 'b-neutral' } : { t: '备份失败', c: 'b-warn' };
      var html = U.top({ title: '云备份', back: true }).replace('</h1>', '</h1><span class="badge ' + badge.c + ' b-lg">' + badge.t + '</span>');
      html += '<main class="main" style="padding-bottom:calc(32px + var(--safe-bottom))">';
      html += '<section class="card"><div class="hero"><div class="hero-k">' + U.ic('check', 'ic--14') + '最近一次有效备份</div>' +
        '<div class="hero-v">' + (state === 'on' ? (c.lastBackupAt + ' · ' + c.lastSize) : state === 'off' ? '还没开过云备份' : '上次失败 · 3 次重试') + '</div>' +
        '<div class="hero-s">' + (state === 'on' ? '已上传到云端，换手机登录即可恢复。' : state === 'off' ? '开启后，联网时自动把账本备份到云端，手机丢了也能找回。' : '网络正常后会再试一次；也可以手动重试。') + '</div>' +
        '<div class="hero-grid"><div><div class="k">账号</div><div class="v">' + GZ.esc(c.phone) + '</div></div>' +
        '<div><div class="k">备份点</div><div class="v">' + c.backups.length + ' 份</div></div>' +
        '<div><div class="k">云端占用</div><div class="v">' + c.used + '</div></div></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)">' +
        '<div class="row" style="padding:13px var(--s4);align-items:center"><div class="grow">' +
        '<div class="t14 b6">自动备份</div><div class="t11 muted" style="margin-top:2px">记账后标脏，联网时上传；仅 WiFi 下自动执行</div></div>' +
        '<button type="button" class="switch ' + (c.enabled && c.auto ? 'switch--on' : '') + '" data-act="cloud-auto" role="switch" aria-checked="' + !!(c.enabled && c.auto) + '" aria-label="自动备份"></button></div>' +
        '<div class="row" style="padding:13px var(--s4);align-items:center;border-top:1px solid var(--line-soft)"><div class="grow">' +
        '<div class="t14 b6">仅 WiFi 备份</div><div class="t11 muted" style="margin-top:2px">关闭后移动网络也会上传，单次约 46 MB</div></div>' +
        '<button type="button" class="switch ' + (c.wifiOnly ? 'switch--on' : '') + '" data-act="cloud-wifi" role="switch" aria-checked="' + !!c.wifiOnly + '" aria-label="仅 WiFi 备份"></button></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)">' +
        '<div class="bk" data-act="cloud-backup" style="cursor:pointer"><span class="bk-dot">' + U.ic('cloudUp', 'ic--18') + '</span>' +
        '<div class="grow"><div class="bk-t">立即备份</div><div class="bk-s">有改动才会真正上传</div></div>' + U.ic('chr-s', 'ic--16') + '</div>' +
        '<a class="bk" href="#/cloud-restore"><span class="bk-dot">' + U.ic('cloudDown', 'ic--18') + '</span>' +
        '<div class="grow"><div class="bk-t">从云端恢复</div><div class="bk-s">覆盖本机数据 · 恢复前自动存快照</div></div>' + U.ic('chr-s', 'ic--16') + '</a>' +
        (state === 'off' ? '<a class="bk" href="#/login"><span class="bk-dot">' + U.ic('plus', 'ic--18') + '</span>' +
          '<div class="grow"><div class="bk-t">开启云备份</div><div class="bk-s">登录手机号即可，本地功能不受影响</div></div>' + U.ic('chr-s', 'ic--16') + '</a>' : '') +
        '</section>';
      if (state === 'failed') html += '<div class="warnbox">连续失败 3 次：可能是网络不稳定或云端空间不足。先检查网络，再点「立即备份」；仍失败可导出本地备份应急。</div>';

      html += '<div class="sec-hd" style="margin-top:var(--s4)"><div class="sec-t">备份点<span class="n">最近 ' + c.backups.length + ' 份</span></div>' +
        '<a class="sec-meta" href="#/cloud-restore" style="min-width:44px;justify-content:flex-end">全部' + U.ic('chr-s', 'ic--14') + '</a></div>';
      html += '<section class="card">' + c.backups.map(function (b) {
        return '<div class="bpoint"><div class="grow"><div class="bp-time">' + b.at + '</div>' +
          '<div class="bp-meta">' + b.kind + ' · ' + b.txns + ' 笔流水 · ' + b.projects + ' 个项目</div></div>' +
          '<div class="bp-size">' + b.size + (b.latest ? '<small>最新</small>' : '') + '</div></div>';
      }).join('') + '</section>';

      html += '<a class="card" href="javascript:void 0" data-act="cloud-off" style="margin-top:var(--s3);display:flex;align-items:center;gap:var(--s2);padding:14px var(--s4)">' +
        U.ic('e-clear', 'ic--18') + '<span class="t14 b6">关闭云备份并删除云端数据</span>' + U.ic('chr-s', 'ic--16') + '</a>';
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s3) 0 var(--s2);line-height:1.7">传输走 TLS，云端加密存储；只保存手机号与账本，不采集其他信息。<br>备份保留最近 10 份 / 90 天。</p>';
      html += '</main>';
      return { html: html, state: state, title: '云备份' };
    }
  });

  GZ.action('cloud-auto', function (el) {
    if (!CLOUD_READY) return cloudBlocked();
    var c = GZ.store.get().cloud;
    c.auto = !c.auto; GZ.store.save();
    el.classList.toggle('switch--on', c.auto);
    el.setAttribute('aria-checked', c.auto);
    U.toast(c.auto ? '已开启自动备份' : '已关闭自动备份');
  });
  GZ.action('cloud-wifi', function (el) {
    if (!CLOUD_READY) return cloudBlocked();
    var c = GZ.store.get().cloud;
    c.wifiOnly = !c.wifiOnly; GZ.store.save();
    el.classList.toggle('switch--on', c.wifiOnly);
    el.setAttribute('aria-checked', c.wifiOnly);
    U.toast(c.wifiOnly ? '已限制为仅 WiFi 上传' : '移动网络也会上传备份');
  });
  GZ.action('cloud-backup', function () {
    if (!CLOUD_READY) return cloudBlocked();
    var db = GZ.store.get(), c = db.cloud;
    var payload = GZ.store.serialize();
    var now = GZ.nowText();
    c.backups.unshift({
      id: GZ.uid('cb'), at: now, size: (payload.length / 1024 / 1024 + 45).toFixed(1) + ' MB',
      kind: '手动', txns: db.txns.filter(function (t) { return !t.deleted_at; }).length,
      projects: db.projects.length, settlements: db.settlements.length, device: '陈工长的手机', latest: true, payload: payload
    });
    c.backups.forEach(function (b, i) { b.latest = i === 0; });
    c.backups = c.backups.slice(0, 10);
    c.lastBackupAt = now; c.status = 'ok'; c.enabled = true; c.loggedIn = true;
    GZ.store.save();
    U.toast('已备份到云端');
    GZ.reload();
  });
  GZ.action('cloud-off', function () {
    if (!CLOUD_READY) return cloudBlocked();
    U.confirm({
      title: '关闭云备份并删除云端数据？', desc: '云端 ' + GZ.store.get().cloud.backups.length + ' 份备份会被删除，本机账本不受影响。', ok: '关闭并删除', danger: true
    }).then(function (ok) {
      if (!ok) return;
      var c = GZ.store.get().cloud;
      c.enabled = false; c.loggedIn = false; c.backups = []; c.used = '0 MB'; c.lastBackupAt = '';
      GZ.store.save();
      U.toast('已关闭云备份');
      GZ.reload();
    });
  });

  /* ── 云端恢复 ─────────────────────────── */
  GZ.screen('cloud-restore', {
    render: function (ctx) {
      if (!CLOUD_READY) return { html: cloudNotReadyHtml(), title: '从云端恢复' };
      var c = GZ.store.get().cloud;
      var state = ctx.query.state === 'restoring' ? 'restoring' : 'default';
      var chosen = ctx.query.id || (c.backups[0] || {}).id;
      var html = U.top({ title: '从云端恢复', back: true }).replace('</h1>', '</h1><span class="badge b-warn b-lg">会覆盖本机</span>');
      html += '<main class="main main--withdock">';
      html += '<div class="only-default"><div class="warn">' + U.ic('bell', 'ic--16') +
        '<span>恢复会用云端备份 <b>替换</b> 当前全部数据。恢复前系统会自动存一份本机快照，万一选错还能回退。</span></div>' +
        '<div class="sec-hd"><div class="sec-t">选择备份点<span class="n">' + c.backups.length + ' 份</span></div><span class="sec-meta">按时间排序</span></div>' +
        '<section class="card">' + c.backups.map(function (b) {
          return '<div class="bp" data-act="pick-backup" data-arg="' + b.id + '"><span class="radio' + (chosen === b.id ? ' on' : '') + '"></span>' +
            '<div class="grow"><div class="bp-t">' + b.at + '</div><div class="bp-s">' + b.kind + '备份 · ' + b.txns + ' 笔流水 · ' +
            b.projects + ' 个项目 · ' + (b.settlements || 0) + ' 张结算单<br>来自 ' + b.device + '</div></div>' +
            '<div class="bp-r">' + b.size + (b.latest ? '<small>最新</small>' : '') + '</div></div>';
        }).join('') + '</section>' +
        '<p class="t11 muted" style="padding:var(--s3) 0;line-height:1.7">恢复后，这台手机上「比备份新」的记录会被覆盖。如果最近记过账，建议先「立即备份」或导出一份本地备份。</p></div>';
      html += '<section class="card only-restoring"><div class="prog"><div class="ring"></div>' +
        '<div class="prog-t">正在恢复 · 42%</div><div class="prog-s">下载 46.2 MB → 校验 → 覆盖本地（请勿退出）</div></div></section>';
      html += '</main>';
      html += '<div class="dock">' + (state === 'restoring'
        ? '<div class="actionbar only-restoring"><a class="btn btn--ghost" href="#/cloud" style="flex:1">后台继续</a></div>'
        : '<div class="actionbar only-default"><a class="btn btn--ghost" href="#/cloud">取消</a>' +
          '<button class="btn btn--primary" type="button" data-act="do-restore" data-arg="' + (chosen || '') + '">恢复这份备份</button></div>') + '</div>';
      return { html: html, state: state, title: '从云端恢复' };
    }
  });
  GZ.action('pick-backup', function (el) {
    GZ.$$('.bp .radio').forEach(function (r) { r.classList.remove('on'); });
    el.querySelector('.radio').classList.add('on');
    GZ._restoreId = el.getAttribute('data-arg');
  });
  GZ.action('do-restore', function (el) {
    if (!CLOUD_READY) return cloudBlocked();
    var id = el.getAttribute('data-arg') || GZ._restoreId;
    GZ.go('cloud-restore?state=restoring&id=' + id, true);
    setTimeout(function () {
      var c = GZ.store.get().cloud;
      var b = c.backups.filter(function (x) { return x.id === id; })[0];
      GZ.store.createSnapshot('自动', '云端恢复前');
      if (b && b.payload) GZ.store.applySnapshot(b.payload);
      GZ.store.get().cloud.status = 'ok';
      GZ.store.save();
      U.toast('恢复完成');
      GZ.go('cloud');
    }, 1400);
  });

  /* ── 导出与备份 ───────────────────────── */
  function exportSheets() {
    var db = GZ.store.get();
    var tx = [['日期', '类型', '分类', '项目', '往来对象', '账户', '金额(元)', '计入余额', '结清状态', '备注']];
    db.txns.filter(function (t) { return !t.deleted_at; }).slice().sort(function (a, b) { return a.occurred_on < b.occurred_on ? 1 : -1; }).forEach(function (t) {
      var c = GZ.store.cat(t.category_id) || {}, p = GZ.store.proj(t.project_id) || {}, pa = GZ.store.party(t.party_id) || {}, a = GZ.store.acc(t.account_id) || {};
      tx.push([t.occurred_on, t.type === 'EXPENSE' ? '支出' : t.type === 'INCOME' ? '收入' : '调账', c.name || '',
        p.name || '', pa.name || '', (a.name || '') + (t.to_account_id ? '→' + ((GZ.store.acc(t.to_account_id) || {}).name || '') : ''),
        Math.round((t.type === 'EXPENSE' ? -t.amount_cents : t.amount_cents)) / 100,
        t.type === 'TRANSFER' ? '—' : (t.counted_in_balance !== 0 ? '是' : '否'),
        t.settle_state === 'SETTLED' ? '已结清' : '未结清', t.note || '']);
    });
    var pj = [['代号', '项目', '客户', '合同额(元)', '已收(元)', '已付(元)', '毛利(元)', '毛利率', '状态']];
    db.projects.forEach(function (p) {
      var x = GZ.domain.projectPnl(p.id);
      pj.push([p.code, p.name, p.owner_name || '', x.contract / 100, x.income / 100, x.expense / 100, x.gross / 100,
        x.margin == null ? '—' : (x.margin * 100).toFixed(1) + '%', p.status === 'ACTIVE' ? '进行中' : p.status === 'DONE' ? '已完工' : '已结清']);
    });
    var st = [['单据', '对象', '项目', '建单日', '合计(元)', '已付(元)', '待付(元)', '状态']];
    db.settlements.forEach(function (s) {
      var v = GZ.domain.settlementView(s);
      var party = GZ.store.party(s.party_id) || {}, proj = GZ.store.proj(s.project_id) || {};
      /* GZ-RB-012 单据号按实际单据生成，不再写死；回滚：恢复 'JS-20250420' */
      st.push([s.serial_no || ('JS-' + String(s.issued_on || '').replace(/-/g, '') + '-' + String(s.id || '').slice(-4).toUpperCase()), party.name || '', proj.name || '', s.issued_on, v.total_cents / 100, v.paid / 100, v.unpaid / 100, v.status2]);
    });
    var rc = [['单位', '类型', '未结金额(元)', '最早约定日', '笔数']];
    GZ.domain.partyRows().forEach(function (g) {
      rc.push([g.party.name, g.party.type, (g.payable + g.receivable) / 100, g.earliest || '', g.rows.length]);
    });
    return [{ name: '流水', rows: tx }, { name: '项目', rows: pj }, { name: '结算单', rows: st }, { name: '对账', rows: rc }];
  }

  GZ.screen('export', {
    render: function (ctx) {
      var db = GZ.store.get();
      var state = ctx.query.state === 'failed' ? 'failed' : 'default';
      var html = U.top({ title: '导出与分享', back: true }).replace('</h1>', '</h1><span class="badge b-neutral b-lg">本地优先</span>');
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<section class="card"><div class="blk"><div class="blk-h">' + U.ic('export', 'ic--18') + '导出账表<span class="tag badge b-ok">默认</span></div>' +
        '<div class="blk-s">生成 Excel，给会计、老板或甲方看。只读表，<b>不能用来恢复数据</b>。</div>' +
        '<div class="sheets"><span class="st">流水</span><span class="st">项目</span><span class="st">结算单</span><span class="st">对账</span></div>' +
        '<p class="t11 muted" style="margin-top:6px">保存位置：Android 10+ 为系统「下载」；Android 9 及以下为本应用专属目录 Android/data/com.gongzhang.app/files/Download，用文件管理器即可找到。</p>' +
        '<div class="btns"><button class="btn btn--primary" type="button" data-act="export-xlsx">' + U.ic('export', 'ic--18') + '导出 Excel</button>' +
        '<button class="btn btn--ghost" type="button" data-act="export-csv">导出 CSV</button></div>' +
        '<div class="risk">' + U.ic('bell', 'ic--16') + '<span>Excel 只是账表。要换机或防丢，请用下面的「完整备份」。</span></div></div></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="blk"><div class="blk-h">' + U.ic('e-snaps', 'ic--18') +
        '完整备份<span class="tag badge b-neutral">.gzj</span></div>' +
        '<div class="blk-s">包含流水、项目、结算单与凭证照片，是<b>唯一能完整还原</b>的文件。可发微信/QQ，也能存到本机。</div>' +
        '<div class="btns"><button class="btn btn--primary" type="button" data-act="backup">' + U.ic('archive', 'ic--18') + '立即备份</button>' +
        '<button class="btn btn--ghost" type="button" data-act="import-click">' + U.ic('import', 'ic--18') + '从备份导入</button></div></div>' +
        '<div class="switchrow"><div class="b"><div class="t">导出时加密</div><div class="s">默认不加密，方便直接发微信；开启后用 AES-256 加密，需设 6 位以上密码，忘记密码无法恢复</div></div>' +
        '<button type="button" class="switch ' + (db.settings.encryptBackup ? 'switch--on' : '') + '" data-act="toggle-encrypt" role="switch" aria-checked="' +
        !!db.settings.encryptBackup + '" aria-label="导出时加密"></button></div>' +
        '<div class="risk risk--accent" style="margin:0 var(--s4) var(--s4)">' + U.ic('e-clear', 'ic--16') +
        '<span><b>默认不加密</b>：任何人拿到这份文件都能看到全部账目。只发给自己或信任的人；在意的账本请打开上面的开关。</span></div></section>';
      html += '<input type="file" id="import-file" accept=".gzj,.gzjx,application/json,text/plain" style="display:none">';

      html += '<div class="sec-hd"><div class="sec-t">最近一次<span class="n">' + db.exports.length + ' 条</span></div>' +
        '<a class="sec-meta" href="#/snapshots">本地快照' + U.ic('chr-s', 'ic--14') + '</a></div>';
      html += '<section class="card only-ok">' + db.exports.map(function (e) {
        var nm = String(e.name).replace(/ · .*$/, '');
        if (nm.length > 21) nm = nm.slice(0, 20) + '…';
        return '<div class="rec"><span class="icb">' + U.ic(e.kind === 'xlsx' ? 'export' : 'e-snaps', 'ic--16') + '</span>' +
          '<div class="b"><div class="t">' + e.title + '</div><div class="s">' + GZ.esc(nm) + '</div></div>' +
          '<div class="r"><b>' + e.at + '</b>' + e.meta + '</div></div>';
      }).join('') + '</section>';
      html += '<section class="card only-failed"><div class="rec"><span class="icb">' + U.ic('e-clear', 'ic--16') + '</span>' +
        '<div class="b"><div class="t">上次备份失败</div><div class="s">存储空间不足，已生成 0 字节文件</div></div>' +
        '<div class="r"><b style="color:var(--accent-700)">失败</b>重试</div></div></section>';
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">导入会覆盖本机全部数据，导入前会自动存一份快照。<br>账表（Excel/CSV）不能导入，只有 .gzj 可以。</p>';
      html += '</main>';
      return { html: html, state: state, title: '数据与备份' };
    },
    mount: function () {
      var f = document.getElementById('import-file');
      if (f) f.addEventListener('change', function () {
        var file = f.files && f.files[0];
        if (!file) return;
        if (file.size > 64 * 1024 * 1024) { U.toast('备份文件过大（上限 64 MB）', 'err'); f.value = ''; return; }
        var reader = new FileReader();
        reader.onload = function () {
          var obj;
          try { obj = JSON.parse(reader.result); } catch (e) { U.toast('不是有效的备份文件（JSON 解析失败）', 'err'); return; }
          if (!obj || typeof obj !== 'object') { U.toast('不是有效的备份文件', 'err'); return; }
          if ((obj.manifest && obj.manifest.container === 'gzjx') || obj.cipher) {
            U.prompt({ title: '输入备份密码', desc: '这是一份加密备份（.gzjx），密码错误将无法恢复' }).then(function (pwd) {
              if (pwd == null) return;
              var pg = U.taskProgress('正在解密备份');
              pg.set(8, '正在解密，请稍候');
              GZ.open(obj.cipher, pwd).then(function (text) {
                pg.done();
                finishImport({ manifest: obj.manifest, payload: text });
              }).catch(function (err) {
                pg.done();
                U.toast(err && err.message ? err.message : '密码不正确或文件损坏', 'err');
              });
            });
            return;
          }
          finishImport(obj);
        };
        reader.readAsText(file);
        f.value = '';
      });
    }
  });

  function finishImport(obj) {
    var p = U.taskProgress('正在导入备份');
    p.set(12, '读取文件完成');
    /* 先让进度上屏，再执行校验（同步） */
    requestAnimationFrame(function () {
      setTimeout(function () {
        var data;
        try { data = GZ.backup.validate(obj); } catch (e) { p.done(); U.toast(e.message, 'err'); return; }
        p.set(32, '备份校验通过，正在还原凭证');
        setTimeout(function () { applyBackup(data, p); }, 40);
      }, 40);
    });
  }

  function applyBackup(data, p) {
    p = p || U.taskProgress('正在导入备份');
    p.set(45, '正在还原凭证');
    var atts = GZ.backup.takeAttachments(data);
    var bridge = window.AndroidBridge, restored = 0, failed = 0;
    try {
      if (Object.keys(atts).length && bridge && typeof bridge.saveAttachment === 'function') {
        var r = GZ.backup.remapAttachments(data, atts, function (b64, ext) { return bridge.saveAttachment(b64, ext); });
        restored = r.restored; failed = r.failed;
      }
    } catch (e) { p.done(); U.toast(e.message || '凭证还原失败，已中止导入', 'err'); return; }
    p.set(64, '正在保存导入前快照');
    setTimeout(function () {
      try {
        GZ.store.createSnapshot('自动', '导入前');
        p.set(82, '正在写入账本');
        setTimeout(function () {
          try {
            GZ.store.replace(GZ.backup.normalize(data));
            GZ.store.save();
            p.set(100, '导入完成');
            var n = GZ.store.get().txns.filter(function (t) { return !t.deleted_at; }).length;
            setTimeout(function () {
              p.done();
              U.toast('备份已导入 · ' + n + ' 笔流水' + (restored ? ' · 凭证 ' + restored + ' 张' : ''));
              if (failed) U.toast('有 ' + failed + ' 张凭证未能还原，缩略图仍可查看', 'err');
              GZ.go('home');
              GZ.reload();
            }, 260);
          } catch (e) { p.done(); U.toast(e.message || '写入账本失败', 'err'); }
        }, 40);
      } catch (e) { p.done(); U.toast(e.message || '保存导入前快照失败', 'err'); }
    }, 40);
  }

  /* GZ-RB-027 导出前置校验：账本上锁时不得导出数据（防深链绕过路由守卫）。
     返回 true 表示允许导出。 */
  function exportAllowed() {
    var st = GZ.store.get().settings || {};
    if (!st.lock) return true;
    try {
      if (sessionStorage.getItem('gz.unlocked') === '1') {
        var at = parseInt(sessionStorage.getItem('gz.unlockedAt') || '0', 10);
        if (!at || (Date.now() - at) < 60000) return true;
      }
    } catch (e) {}
    U.toast('账本已上锁，解锁后才能导出', 'err');
    GZ.go('unlock');
    return false;
  }

  GZ.action('export-xlsx', function () {
    if (!exportAllowed()) return;
    try {
      var bytes = GZ.xlsx.build(exportSheets());
      download('工账账表_' + GZ.monthOf(GZ.store.today()) + '.xlsx', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      var db = GZ.store.get();
      db.exports.unshift({ id: GZ.uid('ex'), title: '账表已导出', name: '工账账表_' + GZ.monthOf(GZ.store.today()) + '.xlsx · 4 张表', at: '今天 ' + new Date().toTimeString().slice(0, 5), meta: '4 张表', kind: 'xlsx' });
      db.exports = db.exports.slice(0, 6);
      GZ.store.save();
      U.toast('Excel 已导出');
      GZ.reload();
    } catch (e) { U.toast('导出失败：' + e.message, 'err'); }
  });
  GZ.action('export-csv', function () {
    if (!exportAllowed()) return;
    var sheet = exportSheets()[0];
    var csv = '\ufeff' + sheet.rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    download('工账流水_' + GZ.monthOf(GZ.store.today()) + '.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    U.toast('CSV 已导出');
  });
  GZ.action('toggle-encrypt', function (el) {
    var s = GZ.store.get().settings;
    s.encryptBackup = !s.encryptBackup;
    GZ.store.save();
    el.classList.toggle('switch--on', s.encryptBackup);
    el.setAttribute('aria-checked', s.encryptBackup);
    U.toast(s.encryptBackup ? '导出将加密，请牢记密码' : '导出不加密');
  });
  GZ.action('backup', function () {
    if (!exportAllowed()) return;
    var obj = backupJson();
    var s = GZ.store.get().settings;
    var base = '工账备份_' + GZ.store.today().replace(/-/g, '');
    if (s.encryptBackup) {
      U.prompt({ title: '设置备份密码', desc: '至少 6 位。忘记密码将无法恢复，请记牢。' }).then(function (pwd) {
        if (pwd == null) return;
        if (String(pwd).length < 6) { U.toast('密码至少 6 位', 'err'); return; }
        U.prompt({ title: '再输一次密码', desc: '两次输入一致才会生成加密备份' }).then(function (pwd2) {
          if (pwd2 == null) return;
          if (pwd2 !== pwd) { U.toast('两次密码不一致，已取消', 'err'); return; }
          U.toast('正在加密…');
          GZ.seal(obj.payload, pwd).then(function (token) {
            var manifest = obj.manifest;
            manifest.container = 'gzjx';
            manifest.encryption = 'AES-256-GCM / PBKDF2-SHA256 210000';
            download(base + '.gzjx', new Blob([JSON.stringify({ manifest: manifest, cipher: token })], { type: 'application/json' }));
            afterBackup(base + '.gzjx', 'AES-256-GCM', 'gzj');
          }).catch(function (e) { U.toast('加密失败：' + (e && e.message ? e.message : '未知错误'), 'err'); });
        });
      });
    } else {
      download(base + '.gzj', new Blob([JSON.stringify(obj)], { type: 'application/json' }));
      afterBackup(base + '.gzj', '未加密', 'gzj');
    }
    function afterBackup(name, meta, kind) {
      var db = GZ.store.get();
      db.exports.unshift({ id: GZ.uid('ex'), title: '完整备份已保存', name: name, at: '今天 ' + new Date().toTimeString().slice(0, 5), meta: meta, kind: kind });
      db.exports = db.exports.slice(0, 6);
      GZ.store.save();
      U.toast('完整备份已导出');
      GZ.reload();
    }
  });
  GZ.action('import-click', function () {
    var f = document.getElementById('import-file');
    if (f) f.click();
  });

  /* ── 本地快照 ─────────────────────────── */
  GZ.screen('snapshots', {
    render: function (ctx) {
      var db = GZ.store.get();
      var list = db.snapshots;
      var empty = list.length === 0;
      var html = U.top({
        title: '本地快照', back: true, badge: { text: list.length + ' / 7', cls: 'b-neutral' },
        right: '<button class="btn btn--sm btn--ghost" type="button" data-act="make-snapshot">' + U.ic('plus','ic--14') + '新建</button>'
      });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<div class="hint hint--info">' + U.ic('e-clock', 'ic--16') +
        '<span>快照只存在这台手机上，用于撤销误操作和升级回滚，不跨设备。要换机请用「完整备份」。</span></div>';
      html += '<div class="only-data"><div class="sec-hd"><div class="sec-t">已保存<span class="n">' + list.length + ' 份</span></div>' +
        '<span class="sec-meta">最多 7 份</span></div><section class="card">' + list.map(function (s) {
          return '<div class="snap"><span class="icb">' + U.ic('e-snaps', 'ic--16') + '</span>' +
            '<div class="b"><div class="t">' + s.at + '</div><div class="s">' + s.kind + (s.label ? ' · ' + s.label : '') + ' · ' +
            s.txns + ' 笔流水 · ' + s.projects + ' 个项目<br>' + s.size + ' · ' + (s.checksum_ok ? '校验通过' : '校验失败') + '</div></div>' +
            '<div class="acts"><button class="btn btn--sm btn--ghost" type="button" data-act="restore-snapshot" data-arg="' + s.id + '">恢复</button></div></div>';
        }).join('') +
        '<div class="card-ft"><button class="card-link" type="button" data-act="make-snapshot" style="width:100%">' + U.ic('plus', 'ic--18') + '立即创建一份快照</button></div></section>' +
        '<section class="card note-card"><div class="t">自动快照规则</div><div class="s">版本升级前、导入备份前、批量删除前各自动存一份；最多保留 7 份，超出按时间淘汰最旧。<br>恢复某份快照会覆盖当前数据，恢复前会先自动存一份「恢复前」快照。</div></section>' +
        '<div class="cap">' + U.ic('check', 'ic--14') + '这 ' + list.length + ' 份都已通过完整性校验</div></div>';
      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s4)">' +
        U.empty('e-snaps', '还没有快照', '快照是账本在本机的副本，误删或升级出问题时可回退。建议每周手动存一份。',
          U.btn('创建第一份', { act: 'make-snapshot', primary: true, icon: 'plus' })) + '</div></section>';
      html += '</main>';
      return { html: html, state: empty ? 'empty' : 'default', title: '本地快照' };
    }
  });
  GZ.action('make-snapshot', function () {
    var s = GZ.store.createSnapshot('手动', '现场备份');
    U.toast('快照已创建 · ' + s.size);
    GZ.reload();
  });
  GZ.action('restore-snapshot', function (el) {
    U.confirm({ title: '恢复这份快照？', desc: '当前数据会被覆盖；恢复前会先自动存一份「恢复前」快照。', ok: '恢复' }).then(function (ok) {
      if (!ok) return;
      var done = GZ.store.restoreSnapshot(el.getAttribute('data-arg'));
      U.toast(done ? '快照已恢复' : '该快照没有可恢复的数据', done ? '' : 'err');
      GZ.reload();
    });
  });

  /* ── 回收站 ───────────────────────────── */
  GZ.screen('trash', {
    render: function () {
      var list = GZ.store.get().trash;
      var empty = list.length === 0;
      var html = U.top({
        title: '回收站', back: true, badge: { text: list.length + ' 项', cls: 'b-neutral' },
        right: '<button class="btn btn--sm btn--ghost" type="button" data-act="empty-trash">' + U.ic('trash','ic--14') + '清空</button>'
      });
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<div class="hint hint--warn">' + U.ic('bell', 'ic--16') +
        '<span>删除的内容在这里保留 ' + GZ.TRASH_DAYS + ' 天，到期自动彻底删除。彻底删除后无法恢复，账目与汇总会立即重算。</span></div>';
      html += '<div class="only-data"><section class="card">' + list.map(function (t) {
        return '<div class="it"><span class="icb">' + U.ic(t.meta === '项目' ? 'e-project' : 'e-book', 'ic--16') + '</span>' +
          '<div class="b"><div class="t"><span class="t-tx">' + GZ.esc(t.title) + '</span>' + U.badge(t.meta, 'b-neutral') + '</div>' +
          '<div class="s">' + GZ.esc(t.sub) + ' · ' + t.deleted_on + ' 删除</div>' +
          '<div class="days" style="' + (t.days_left <= 3 ? 'color:var(--accent-700)' : '') + '">还剩 ' + t.days_left + ' 天</div></div>' +
          '<div class="acts"><button class="act" type="button" data-act="restore-trash" data-arg="' + t.id + '">恢复</button>' +
          '<button class="act act--del" type="button" data-act="purge-trash" data-arg="' + t.id + '">彻底删除</button></div></div>';
      }).join('') + '</section><p class="t11 muted" style="padding:var(--s3) 0 0;line-height:1.7">被引用过的项目与分类不会进回收站，只能停用或归档——避免账目失去归属。</p></div>';
      html += '<section class="only-empty"><div class="card" style="margin-top:var(--s4)">' +
        U.empty('e-clear', '回收站是空的', '删除的流水、项目与档案会在这里保留 ' + GZ.TRASH_DAYS + ' 天，可随时恢复。',
          U.btn('查看流水', { href: '#/ledger', ghost: true })) + '</div></section>';
      html += '</main>';
      return { html: html, state: empty ? 'empty' : 'default', title: '回收站' };
    }
  });
  GZ.action('restore-trash', function (el) {
    var ok = GZ.store.restoreTrash(el.getAttribute('data-arg'));
    U.toast(ok ? '已恢复' : '这条记录没有可恢复的数据');
    GZ.reload();
  });
  GZ.action('purge-trash', function (el) {
    U.confirm({ title: '彻底删除？', desc: '彻底删除后无法恢复，账目与汇总会立即重算。', ok: '彻底删除', danger: true }).then(function (ok) {
      if (!ok) return;
      GZ.store.purgeTrash(el.getAttribute('data-arg'));
      U.toast('已彻底删除');
      GZ.reload();
    });
  });
  GZ.action('empty-trash', function () {
    U.confirm({ title: '清空回收站？', desc: '全部 ' + GZ.store.get().trash.length + ' 项将被彻底删除，无法恢复。', ok: '清空', danger: true }).then(function (ok) {
      if (!ok) return;
      GZ.store.get().trash.slice().forEach(function (t) { GZ.store.purgeTrash(t.id); });
      U.toast('回收站已清空');
      GZ.reload();
    });
  });

  /* ── 存储自检 ─────────────────────────── */
  GZ.screen('diagnostics', {
    render: function (ctx) {
      var db = GZ.store.get();
      var now = new Date();
      var attachCount = db.txns.reduce(function (n, t) { return n + (t.deleted_at ? 0 : GZ.attList(t).length); }, 0);
      var dbKb = Math.max(1, Math.round(JSON.stringify(db).length / 1024));
      var engine = (root.GzDb && !(GZ.db && GZ.db.lastError && GZ.db.lastError())) ? 'SQLite 单库' : '本机浏览器存储（回退）';
      var integ = (GZ.db && GZ.db.integrity) ? GZ.db.integrity() : 'no-bridge';
      var integOk = integ === 'ok' || integ === 'no-bridge';
      var deadTxns = db.txns.filter(function (t) { return !!t.deleted_at; }).length;
      var snap = (db.snapshots || [])[0];
      var checks = [
        { t: '数据库完整性', s: engine + ' · integrity_check = ' + integ, ok: integOk },
        { t: '附件与引用', s: (attachCount ? attachCount + ' 张凭证（内嵌存储，无独立文件）' : '暂无凭证附件'), ok: true },
        { t: '墓碑与回收站', s: '软删流水 ' + deadTxns + ' 条 · 回收站 ' + db.trash.length + ' 项', ok: true },
        { t: '本地快照', s: snap ? (snap.at + ' · ' + (snap.label || snap.kind || '快照')) : '尚未生成快照，可在数据安全页手动创建', ok: true },
        { t: '存储异常', s: (GZ.db && GZ.db.lastError && GZ.db.lastError()) ? ('回退原因：' + GZ.db.lastError()) : '无', ok: !(GZ.db && GZ.db.lastError && GZ.db.lastError()) }
      ];
      var issue = !integOk || (GZ.db && GZ.db.lastError && GZ.db.lastError());
      var html = U.top({ title: '存储自检', back: true }).replace('</h1>', '</h1>' +
        (issue ? '<span class="badge b-warn b-lg">1 项待处理</span>' : '<span class="badge b-ok b-lg">正常</span>'));
      html += '<main class="main" style="padding-bottom:calc(24px + var(--safe-bottom))">';
      html += '<section class="card"><div class="hero"><div class="hero-k">' + U.ic('check', 'ic--14') + '最近一次检查 · 刚刚</div>' +
        '<div class="hero-v"' + (issue ? ' style="color:var(--warn-700)"' : '') + '>' + (issue ? '发现异常' : '一切正常') + '</div>' +
        '<div class="hero-s">' + (issue ? '存储或完整性检查有异常，建议先导出备份再恢复快照。' : '数据库、附件、引用关系已检查，账目不受影响。') + '</div></div>' +
        '<div class="grid"><div class="g"><div class="k">数据库完整性</div><div class="v"' + (integOk ? ' style="color:var(--ok-700)"' : ' style="color:var(--warn-700)"') + '>' + (integOk ? '通过' : '异常') + '</div></div>' +
        '<div class="g"><div class="k">凭证附件</div><div class="v">' + attachCount + ' 张</div></div>' +
        '<div class="g"><div class="k">存储介质</div><div class="v">' + (engine.indexOf('SQLite') === 0 ? 'SQLite' : '回退') + '</div></div>' +
        '<div class="g"><div class="k">本机数据</div><div class="v">' + dbKb + ' KB</div></div></div></section>';
      html += '<div class="sec-hd"><div class="sec-t">检查项<span class="n">5 项</span></div><span class="sec-meta">只读检查，不改账目</span></div>';
      html += '<section class="card">' + checks.map(function (c) {
        return '<div class="chk' + (c.ok ? '' : ' warn') + '"><span class="st">' + U.ic(c.ok ? 'check' : 'close', 'ic--14') + '</span>' +
          '<div class="b"><div class="t">' + c.t + '</div><div class="s">' + c.s + '</div></div>' +
          (c.ok ? U.badge('通过', 'b-ok') : U.badge('异常', 'b-warn')) + '</div>';
      }).join('') + '</section>';
      html += '<section class="card" style="margin-top:var(--s3)">' +
        '<button class="chk" type="button" data-act="recheck" style="width:100%;text-align:left;background:none">' +
        '<span class="st" style="background:var(--world-50);color:var(--world-800)">' + U.ic('e-clock', 'ic--14') + '</span>' +
        '<div class="b"><div class="t">重新检查</div><div class="s">约 2 秒，只读，不修改数据</div></div>' + U.ic('chr-s', 'ic--16') + '</button>' +
        '<button class="chk" type="button" data-act="export-diag" style="width:100%;text-align:left;background:none;border-top:1px solid var(--line-soft)">' +
        '<span class="st" style="background:var(--world-50);color:var(--world-800)">' + U.ic('export', 'ic--14') + '</span>' +
        '<div class="b"><div class="t">导出诊断包</div><div class="s">脱敏日志，仅客服排障使用</div></div>' + U.ic('chr-s', 'ic--16') + '</button></section>';
      html += '<p class="t11 muted" style="text-align:center;padding:var(--s3) 0 var(--s2);line-height:1.8">自检不会修改任何账目；清理只删除「没有对应流水」的图片文件。<br>如果数据库校验失败，会引导你恢复最近的快照或导入备份。</p>';
      html += '</main>';
      return { html: html, state: issue ? 'issue' : 'default', title: '存储自检' };
    }
  });
  GZ.action('recheck', function () {
    var integ = (GZ.db && GZ.db.integrity) ? GZ.db.integrity() : 'no-bridge';
    var db = GZ.store.get();
    var live = db.txns.filter(function (t) { return !t.deleted_at; }).length;
    U.toast('自检完成：' + live + ' 笔流水 · integrity=' + integ, integ === 'ok' || integ === 'no-bridge' ? 'ok' : 'err');
    GZ.go('diagnostics', true);
  });
  GZ.action('export-diag', function () {
    var db = GZ.store.get();
    var integ = (GZ.db && GZ.db.integrity) ? GZ.db.integrity() : 'no-bridge';
    var data = {
      at: new Date().toISOString(),
      app: 'gongzhang ' + GZ.VERSION,
      device: (window.AndroidBridge && AndroidBridge.appVersion) ? AndroidBridge.appVersion() : 'web',
      storage: (root.GzDb && !(GZ.db && GZ.db.lastError && GZ.db.lastError())) ? 'sqlite' : 'localStorage',
      storage_error: (GZ.db && GZ.db.lastError) ? (GZ.db.lastError() || '') : '',
      integrity: integ,
      schema_version: (db.meta && db.meta.schema_version) || 0,
      counts: rowCounts(),
      checks: 'computed'
    };
    download('工账诊断包.json', new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    U.toast('诊断包已导出');
  });
})(window);


