/* 结算单 · 批量导入导出页
   模板下载 → 选文件 → 逐行校验预览 → 确认落库（新建草稿 / 覆盖草稿）。
   导出与模板同一套表头，电脑上改完可以直接再导入。 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  var lastRun = null;   /* 本次会话最近一次导入结果，用于页面顶部回执 */

  function colRow(c) {
    return '<div class="io-col"><div class="io-k">' + GZ.esc(c.title) +
      (c.req ? '<span class="io-flag io-flag--req">必填</span>' : '<span class="io-flag io-flag--opt">可空</span>') + '</div>' +
      '<div class="io-d">' + GZ.esc(c.desc || '') + '</div></div>';
  }

  GZ.screen('settlement-io', {
    render: function (ctx) {
      var projectId = ctx.query.project || '';
      var proj = projectId ? GZ.store.proj(projectId) : null;
      if (projectId && !proj) projectId = '';
      var title = proj ? '结算单批量导入' : '结算单批量导入导出';

      var html = U.top({ title: title, back: true }).replace('</h1>',
        '</h1><span class="badge b-neutral b-lg">' + (proj ? GZ.esc(String(proj.name).split(' ').slice(0, 2).join(' ')) : '全部项目') + '</span>');
      html += '<main class="main" style="padding-bottom:calc(28px + var(--safe-bottom))">';

      if (lastRun) {
        var out = lastRun;
        html += '<section class="card"><div class="blk">' +
          '<div class="blk-h">' + U.ic('check-circle', 'ic--18') + '刚导入完成<span class="tag badge b-ok">' + out.lines + ' 行</span></div>' +
          '<div class="blk-s">' + GZ.stlIO.resultText(out) + '。导入的都是草稿，核对无误后在结算单里「确认」。</div>' +
          '<div class="io-links">' + out.links.map(function (x) {
            return '<a class="io-link" href="#/settlement/' + x.id + '">' + GZ.esc(x.text) + U.ic('chr-s', 'ic--14') + '</a>';
          }).join('') + '</div></div></section>';
      }

      html += '<section class="card"' + (lastRun ? ' style="margin-top:var(--s3)"' : '') + '><div class="blk">' +
        '<div class="blk-h">' + U.ic('template', 'ic--18') + '标准模板<span class="tag badge b-neutral">.xlsx</span></div>' +
        '<div class="blk-s">点下面的按钮下载模板。13 列表头与结算单字段一一对应：<b>一行一项明细</b>，同一张单的多行用「结算单号」归到一起；' +
        '导入只认这份表头，列名不要改。</div>' +
        '<div class="btns">' +
        '<button class="btn btn--primary" type="button" data-act="stl-tpl" data-arg="xlsx">' + U.ic('export', 'ic--18') + 'Excel 模板</button>' +
        '<button class="btn btn--ghost" type="button" data-act="stl-tpl" data-arg="csv">' + U.ic('export', 'ic--18') + 'CSV 模板</button>' +
        '</div></div>' +
        '<details class="io-fields"><summary>字段与校验规则（' + GZ.stlIO.COLUMNS.length + ' 列）' + U.ic('chd', 'ic--18') + '</summary>' +
        '<div class="io-cols">' + GZ.stlIO.COLUMNS.map(colRow).join('') + '</div>' +
        '<p class="io-tip">校验口径与 App 里「新建结算单」一致：数量 × 单价四舍五入到分，再加调整。' +
        '项目、结算对象的名称必须与 App 里已有的完全一致（空格不敏感），否则该行报错、整张单不导入。</p></details></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="blk">' +
        '<div class="blk-h">' + U.ic('import', 'ic--18') + '从模板导入<span class="tag badge b-accent">先校验</span></div>' +
        '<div class="blk-s">选填好的 .xlsx 或 .csv：先读表头、再逐行校验，' +
        '<b>错误会指出第几行、哪一列</b>；有问题的结算单整张不导入，没问题的照常导入。</div>' +
        '<div class="btns"><button class="btn btn--primary" type="button" data-act="stl-import">' +
        U.ic('import', 'ic--18') + '选择文件并校验</button></div>' +
        '<div class="risk">' + U.ic('bell', 'ic--16') +
        '<span>导入只生成草稿：确认与付款仍在 App 里操作，已确认 / 已付款的单不会被覆盖。</span></div>' +
        '</div><input type="file" id="stl-file" accept=".xlsx,.csv,.txt" style="display:none"></section>';

      html += '<section class="card" style="margin-top:var(--s3)"><div class="blk">' +
        '<div class="blk-h">' + U.ic('export', 'ic--18') + '导出结算单<span class="tag badge b-neutral">可再导入</span></div>' +
        '<div class="blk-s">导出与模板同一套表头：' + (proj ? '<b>本项目</b>的' : '<b>全部</b>的') +
        '结算单按「一行一项」摊平，在电脑上整理后可以直接导回来（草稿单按结算单号覆盖）。</div>' +
        '<div class="btns btns--stack">' +
        '<button class="btn btn--primary" type="button" data-act="stl-export" data-arg="xlsx:' + (proj ? 'project' : 'all') + '">' +
        U.ic('export', 'ic--18') + (proj ? '导出本项目 Excel' : '导出全部 Excel') + '</button>' +
        '<button class="btn btn--ghost" type="button" data-act="stl-export" data-arg="csv:' + (proj ? 'project' : 'all') + '">' +
        U.ic('export', 'ic--18') + (proj ? '导出本项目 CSV' : '导出全部 CSV') + '</button></div>' +
        (proj ? '<a class="io-switch" href="#/settlement-io">改为导出全部项目' + U.ic('chr-s', 'ic--14') + '</a>' : '') +
        '</div></section>';

      html += '<p class="t11 muted" style="text-align:center;padding:var(--s4) 0 var(--s2);line-height:1.8">' +
        '表格只在本机读取，不上传。导出的文件在系统「下载」目录或分享面板里。</p>';
      html += '</main>';
      return { html: html, title: title };
    },
    mount: function () {
      var f = document.getElementById('stl-file');
      if (!f) return;
      f.addEventListener('change', function () {
        var file = f.files && f.files[0];
        f.value = '';
        if (!file) return;
        var pg = U.taskProgress('正在读取表格');
        GZ.stlIO.readTable(file).then(function (table) {
          pg.set(62, '正在逐行校验');
          var parsed;
          try {
            parsed = GZ.stlIO.parse(table.rows);
          } catch (e) {
            pg.done();
            U.toast('校验出错：' + e.message, 'err');
            return;
          }
          pg.done();
          preview(parsed, file.name, table.sheet);
        }).catch(function (e) {
          pg.done();
          U.sheet({
            title: '这个文件读不了',
            desc: file.name,
            body: '<p style="text-align:left;margin-top:12px">' + GZ.esc((e && e.message) || '文件格式不对') + '</p>',
            actions: [{ key: 'no', label: '知道了', cls: 'btn--ghost', run: function () {} }]
          });
        });
      });
    }
  });

  function preview(parsed, fileName, sheetName) {
    var errs = parsed.headerErrors.map(function (m) { return { row: 0, msg: m }; }).concat(parsed.errors);
    if (parsed.headerErrors.length) {
      U.sheet({
        title: '模板格式不对',
        desc: fileName + (sheetName ? ' · 工作表「' + sheetName + '」' : ''),
        body: '<div class="io-errs">' + errs.map(function (e) {
          return '<div class="io-err">' + GZ.esc(e.msg) + '</div>';
        }).join('') + '</div>',
        actions: [{ key: 'no', label: '知道了', cls: 'btn--ghost', run: function () {} }]
      });
      return;
    }

    var groups = parsed.groups;
    var upd = groups.filter(function (g) { return g.mode === 'update'; }).length;
    var lines = groups.reduce(function (s, g) { return s + g.lines.length; }, 0);
    var body = '<div class="io-sum">' +
      '<div>可导入 <b class="io-ok">' + groups.length + '</b> 张结算单（新建 ' + (groups.length - upd) +
      (upd ? '、覆盖草稿 ' + upd : '') + '），共 <b>' + lines + '</b> 行明细</div>' +
      (parsed.skippedRows ? '<div class="io-bad">不导入 <b>' + parsed.skippedRows + '</b> 行（所属单据有问题）</div>' : '') +
      '</div>';
    if (parsed.notices.length) {
      body += '<div class="io-note">' + parsed.notices.map(function (m) { return GZ.esc(m); }).join('<br>') + '</div>';
    }
    if (errs.length) {
      body += '<div class="io-errs">' + errs.slice(0, 40).map(function (e) {
        return '<div class="io-err">' + (e.row ? '第 ' + e.row + ' 行：' : '') + GZ.esc(e.msg) + '</div>';
      }).join('') + (errs.length > 40 ? '<div class="io-err">…还有 ' + (errs.length - 40) + ' 处，先改前 40 处再导入</div>' : '') +
        '</div>';
    }

    var actions = [{ key: 'no', label: '取消', cls: 'btn--ghost', run: function () {} }];
    if (groups.length) {
      actions.push({
        key: 'yes', label: '导入 ' + groups.length + ' 张', cls: 'ok', run: function () { doImport(parsed); }
      });
    }
    U.sheet({
      title: groups.length ? '校验通过，可以导入' : '没有可导入的行',
      desc: fileName + (sheetName ? ' · 工作表「' + sheetName + '」' : ''),
      body: body,
      actions: actions
    });
  }

  function doImport(parsed) {
    var out;
    try {
      out = GZ.stlIO.apply(parsed);
    } catch (e) {
      U.toast('导入失败：' + e.message, 'err');
      return;
    }
    out.links = out.ids.slice(0, 5).map(function (id) {
      var st = GZ.store.stl(id);
      if (!st) return null;
      var party = GZ.store.party(st.party_id);
      return { id: id, text: GZ.stlIO.serialOf(st) + ' · ' + (party ? party.name : '') + ' ' + GZ.yuan(st.total_cents) };
    }).filter(Boolean);
    if (out.ids.length > 5) out.links.push({ id: out.ids[0], text: '另有 ' + (out.ids.length - 5) + ' 张，去项目详情看' });
    lastRun = out;
    U.toast('已导入：' + GZ.stlIO.resultText(out));
    GZ.reload();
  }

  GZ.action('stl-tpl', function (el) {
    GZ.stlIO.saveTemplate(el.getAttribute('data-arg') === 'csv' ? 'csv' : 'xlsx', false);
  });

  GZ.action('stl-export', function (el) {
    var arg = String(el.getAttribute('data-arg') || 'xlsx:all').split(':');
    var pid = arg[1] === 'project' ? (GZ.parse().query.project || '') : '';
    GZ.stlIO.saveExport(pid, arg[0] === 'csv' ? 'csv' : 'xlsx', false);
  });

  GZ.action('stl-import', function () {
    var f = document.getElementById('stl-file');
    if (f) f.click();
  });
})(window);
