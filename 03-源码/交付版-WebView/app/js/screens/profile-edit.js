/* 我的 · 个人资料 / 施工队编辑 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('profile-edit', {
    render: function () {
      var db = GZ.store.get();
      var p = db.profile, team = db.team;
      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' +
        '<div class="grow"><h1>编辑资料</h1><div class="appsub">个人账号与施工队信息</div></div></header></div>';
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="pe-name">姓名 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="pe-name" type="text" value="' + GZ.esc(p.name) + '"></div></div>' +
        '<div class="field"><label class="field-lb" for="pe-phone">手机号 <span class="req">*</span></label>' +
        /* GZ-RB-016 手机号与登录账号一致，只读；回滚：去掉 readonly 与提示 */
        '<div class="field-in field-in--lg"><input id="pe-phone" type="tel" inputmode="tel" value="' + GZ.esc(p.phone) + '" readonly tabindex="-1" style="color:var(--muted)"></div>' +
        '<p class="t11 muted" style="margin-top:6px">手机号即登录账号，不可修改；如需更换请联系客服。</p></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pe-years">从业年限</label>' +
        '<div class="field-in"><input id="pe-years" type="number" inputmode="numeric" min="0" max="60" value="' + (p.years_experience || 0) + '"><span class="t12 muted">年</span></div></div>' +
        '</div></section>';
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>施工队</h2><span class="r">团队信息</span></div><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="pe-team">施工队名称</label>' +
        '<div class="field-in field-in--lg"><input id="pe-team" type="text" value="' + GZ.esc(team.name) + '"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pe-teamnote">团队说明</label>' +
        '<div class="field-in"><input id="pe-teamnote" type="text" value="' + GZ.esc(team.note || '') + '" placeholder="例如：4 个在施工程 · 100% 验收达标"></div></div>' +
        '</div></section>';
      /* GZ-RB-016 补充常用资料字段；回滚：删除本段与 save 中的对应赋值 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>常用信息</h2><span class="r">选填</span></div><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="pe-addr">常驻地址</label><div class="field-in"><input id="pe-addr" type="text" value="' + GZ.esc(p.address || '') + '" placeholder="例如：杭州市西湖区文三路 100 号"></div></div>' +
        '<div class="field"><label class="field-lb" for="pe-bank">收款开户行</label><div class="field-in"><input id="pe-bank" type="text" value="' + GZ.esc(p.bank || '') + '" placeholder="例如：建设银行杭州文晖支行"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pe-note">备注</label><div class="field-in"><input id="pe-note" type="text" value="' + GZ.esc(p.note || '') + '" placeholder="例如：擅长水电、可开票"></div></div>' +
        '</div></section>';
      html += '<p class="tips">姓名、手机号会显示在账号与登录、导出账表；施工队名称会显示在首页与对账。</p>';
      html += '</main><div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="#/profile">取消</a>' +
        '<button class="btn btn--primary" type="button" data-act="save-profile">' + U.ic('check', 'ic--18') + '保存资料</button></div></div>';
      return { html: html, title: '编辑资料' };
    }
  });

  GZ.action('save-profile', function () {
    var name = (document.getElementById('pe-name').value || '').trim();
    var phone = (document.getElementById('pe-phone').value || '').trim();
    var years = parseInt(document.getElementById('pe-years').value, 10) || 0;
    var teamName = (document.getElementById('pe-team').value || '').trim();
    var teamNote = (document.getElementById('pe-teamnote').value || '').trim();
    if (!name) { U.toast('请填写姓名', 'err'); return; }
    if (!/^1\d{10}$/.test(phone.replace(/\s/g, ''))) { U.toast('请输入 11 位有效手机号', 'err'); return; }
    if (years < 0 || years > 60) { U.toast('从业年限需在 0–60 年', 'err'); return; }
    if (!teamName) { U.toast('请填写施工队名称', 'err'); return; }
    var db = GZ.store.get();
    db.profile.name = name;
    db.profile.phone = phone;
    db.profile.years_experience = years;
    /* GZ-RB-016 选填资料 */
    db.profile.address = (document.getElementById('pe-addr').value || '').trim();
    db.profile.bank = (document.getElementById('pe-bank').value || '').trim();
    db.profile.note = (document.getElementById('pe-note').value || '').trim();
    db.team.name = teamName;
    db.team.note = teamNote;
    GZ.store.audit('profile', 'UPDATE', null, { name: name });
    GZ.store.save();
    U.toast('资料已保存');
    GZ.go('profile', true);
  });
})(window);
