/* 我的 · 个人资料编辑 */
(function (root) {
  'use strict';
  var GZ = root.GZ, U = GZ.ui;

  GZ.screen('profile-edit', {
    render: function () {
      var db = GZ.store.get();
      var p = db.profile;
      var html = '<div class="top top--paper"><div class="statusbar" aria-hidden="true"></div>' +
        '<header class="appbar"><button class="back" type="button" data-back aria-label="返回">' + U.ic('back', 'ic--24') + '</button>' +
        '<div class="grow"><h1>编辑资料</h1><div class="appsub">姓名与联系方式</div></div></header></div>';
      html += '<main class="main main--withdock">';
      html += '<section class="card"><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="pe-name">姓名 <span class="req">*</span></label>' +
        '<div class="field-in field-in--lg"><input id="pe-name" type="text" value="' + GZ.esc(p.name) + '"></div></div>' +
        '<div class="field"><label class="field-lb" for="pe-phone">手机号 <span class="req">*</span></label>' +
        /* GZ-RB-049：账号体系已移除，手机号改回本地资料字段，可自由修改 */
        '<div class="field-in field-in--lg"><input id="pe-phone" type="tel" inputmode="tel" value="' + GZ.esc(p.phone) + '"></div>' +
        '<p class="t11 muted" style="margin-top:6px">手机号只保存在本机，用于导出账表与联系信息，可随时修改。</p></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pe-years">从业年限</label>' +
        '<div class="field-in"><input id="pe-years" type="number" inputmode="numeric" min="0" max="60" value="' + (p.years_experience || 0) + '"><span class="t12 muted">年</span></div></div>' +
        '</div></section>';
      /* GZ-RB-051：施工队名称/说明不在任何页面展示，且「认证」无真实来源，均从资料页移除 */
      html += '<section class="card" style="margin-top:var(--s3)"><div class="card-hd"><h2>常用信息</h2><span class="r">选填</span></div><div class="card-bd">' +
        '<div class="field"><label class="field-lb" for="pe-addr">常驻地址</label><div class="field-in"><input id="pe-addr" type="text" value="' + GZ.esc(p.address || '') + '" placeholder="例如：杭州市西湖区文三路 100 号"></div></div>' +
        '<div class="field"><label class="field-lb" for="pe-bank">收款开户行</label><div class="field-in"><input id="pe-bank" type="text" value="' + GZ.esc(p.bank || '') + '" placeholder="例如：建设银行杭州文晖支行"></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-lb" for="pe-note">备注</label><div class="field-in"><input id="pe-note" type="text" value="' + GZ.esc(p.note || '') + '" placeholder="例如：擅长水电、可开票"></div></div>' +
        '</div></section>';
      html += '<p class="tips">姓名与手机号会用于导出账表抬头与联系信息，只保存在本机。</p>';
      html += '</main><div class="dock"><div class="actionbar">' +
        '<a class="btn btn--ghost" href="#/profile">取消</a>' +
        '<button class="btn btn--primary" type="button" data-act="save-profile">' + U.ic('check', 'ic--18') + '保存资料</button></div></div>';
      return { html: html, title: '编辑资料' };
    }
  });

  GZ.action('save-profile', function () {
    var name = (document.getElementById('pe-name').value || '').trim();
    var phone = (document.getElementById('pe-phone').value || '').replace(/\s/g, '');
    var years = parseInt(document.getElementById('pe-years').value, 10) || 0;
    if (!name) { U.toast('请填写姓名', 'err'); return; }
    if (!/^1\d{10}$/.test(phone.replace(/\s/g, ''))) { U.toast('请输入 11 位有效手机号', 'err'); return; }
    if (years < 0 || years > 60) { U.toast('从业年限需在 0–60 年', 'err'); return; }
    var db = GZ.store.get();
    db.profile.name = name;
    db.profile.phone = phone;
    db.profile.years_experience = years;
    /* GZ-RB-016 选填资料 */
    db.profile.address = (document.getElementById('pe-addr').value || '').trim();
    db.profile.bank = (document.getElementById('pe-bank').value || '').trim();
    db.profile.note = (document.getElementById('pe-note').value || '').trim();
    GZ.store.audit('profile', 'UPDATE', null, { name: name });
    GZ.store.save();
    U.toast('资料已保存');
    GZ.go('profile', true);
  });
})(window);
