/* 工事簿 · 板块注册表
   新增板块只需定义 { id, name, desc, icon, mount(root) }，并注册到 window.MODULES；
   首页宫格、路由 #/m/<id>、我的页开关都会自动生效。 */
(function () {
  'use strict';

  const SAFETY_ITEMS = [
    { key: 'ppe', title: '个人防护', hint: '安全帽、反光衣、劳保鞋' },
    { key: 'edge', title: '临边与洞口', hint: '防护栏杆、盖板、安全网' },
    { key: 'power', title: '临时用电', hint: '配电箱、漏保、线缆架空' },
    { key: 'fire', title: '消防与通道', hint: '灭火器、动火证、通道畅通' }
  ];

  function safetyKey() {
    return 'gsb.safety.' + Model.dayKey(Date.now());
  }

  function safetyState() {
    try {
      return JSON.parse(localStorage.getItem(safetyKey()) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function saveSafety(state) {
    localStorage.setItem(safetyKey(), JSON.stringify(state));
  }

  function renderSafety(root) {
    const state = safetyState();
    const checked = SAFETY_ITEMS.filter((x) => state[x.key]).length;
    const bad = SAFETY_ITEMS.filter((x) => state[x.key] === 'bad');

    const rows = SAFETY_ITEMS.map((item) => {
      const v = state[item.key];
      return (
        '<div class="check-item" data-key="' + item.key + '">' +
          '<div class="ci"><b>' + UI.esc(item.title) + '</b><span>' + UI.esc(item.hint) + '</span></div>' +
          '<div class="opts">' +
            '<button class="opt ' + (v === 'ok' ? 'on-ok' : '') + '" type="button" data-v="ok">正常</button>' +
            '<button class="opt ' + (v === 'bad' ? 'on-bad' : '') + '" type="button" data-v="bad">异常</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    root.innerHTML =
      '<header class="page-head">' +
        '<a class="back-btn" href="#/home" aria-label="返回">' + UI.icon('chevron') + '</a>' +
        '<div class="pt"><p class="kicker">板块 · 每日四查</p><h1>安全巡检</h1>' +
          '<p>四项排查，异常一键转为待办事项，纳入同一份清单。</p></div>' +
      '</header>' +
      '<div class="safety-sum">' +
        '<div class="ss-top"><b>' + (bad.length ? '发现 ' + bad.length + ' 项异常' : (checked === 4 ? '今日四项全部正常' : '今日尚未完成巡检')) + '</b>' +
          '<span>' + Model.stamp(Date.now()).split(' ')[0] + ' ' + Model.timeHM(Date.now()) + '</span></div>' +
        '<p>' + (bad.length ? '异常项请尽快安排整改，并用随手记留痕（可附费用）。' : '点击“正常/异常”逐项打点，异常项会自动生成一条待办。') + '</p>' +
        '<div class="ss-num">' +
          '<div><b>' + checked + '<small>/4</small></b><span>已检查</span></div>' +
          '<div class="bad"><b>' + bad.length + '</b><span>异常</span></div>' +
          '<div><b>' + (4 - checked) + '</b><span>未检查</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="section-head"><h2>检查项</h2><span class="link">当天有效</span></div>' +
      '<div class="check-card">' + rows + '</div>' +
      (bad.length
        ? '<div class="pad" style="margin-top:12px"><button class="row-btn primary" type="button" id="safetyToNote">' +
            UI.icon('plus') + ' 把异常记为事项（可附整改费用）</button></div>'
        : '<div class="note-box"><b>提示：</b>“异常”会留痕到今天的巡检记录；需要整改时再转成事项，避免漏项。巡检状态仅存在本机，第二天自动重置。</div>') +
      '<div class="foot-note">板块可扩展：新增板块不修改主流程，见 README 的 registerModule 说明。</div>';

    root.querySelectorAll('.check-item').forEach((row) => {
      row.querySelectorAll('.opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = safetyState();
          const key = row.getAttribute('data-key');
          const val = btn.getAttribute('data-v');
          st[key] = st[key] === val ? undefined : val;
          if (!st[key]) delete st[key];
          saveSafety(st);
          renderSafety(root);
        });
      });
    });

    const toNote = root.querySelector('#safetyToNote');
    if (toNote) {
      toNote.addEventListener('click', () => {
        const names = bad.map((x) => x.title).join('、');
        App.openNew({
          text: '安全巡检异常：' + names + '。现场需要整改，安排班组今天内处理并复查。',
          tags: ['安全巡检']
        });
      });
    }
  }

  function renderMaterials(root) {
    root.innerHTML =
      '<header class="page-head">' +
        '<a class="back-btn" href="#/home" aria-label="返回">' + UI.icon('chevron') + '</a>' +
        '<div class="pt"><p class="kicker">预留板块</p><h1>材料签收</h1>' +
          '<p>这是模块化结构中的扩展位，用于演示“后续新增板块”如何接入。</p></div>' +
      '</header>' +
      '<div class="reserved">' +
        '<div class="rico">' + UI.icon('box') + '</div>' +
        '<b>扩展位已就绪</b>' +
        '<p>板块注册后会自动出现在首页宫格，并获得独立路由 <code>#/m/materials</code>，' +
        '不必改动记事、清单、提醒的主流程。</p>' +
      '</div>' +
      '<div class="section-head"><h2>接入方式</h2></div>' +
      '<div class="card card-pad">' +
        '<div style="font-size:11.5px;line-height:1.7;color:var(--muted)">' +
          '在 <b style="color:var(--ink-2)">modules.js</b> 里追加：' +
          '<pre class="code-snippet">App.registerModule({\n  id: \'materials\',\n  name: \'材料签收\',\n  icon: \'box\',\n  enabled: false,\n  mount(root) {\n    /* 板块页面 */\n  }\n});</pre>' +
        '</div>' +
      '</div>' +
      '<div class="note-box"><b>为什么现在留空：</b>签收涉及供应商、单据与对账口径，等现场流程确认后再落地，避免提前绑死数据结构。</div>';
  }

  window.MODULES = [
    {
      id: 'notes',
      name: '临时事项',
      desc: '记事 · 记账 · 提醒',
      icon: 'note',
      core: true,
      enabled: true
    },
    {
      id: 'safety',
      name: '安全巡检',
      desc: '每日四查 · 异常转事项',
      icon: 'shield',
      enabled: true,
      mount: renderSafety
    },
    {
      id: 'materials',
      name: '材料签收',
      desc: '预留扩展位',
      icon: 'box',
      enabled: false,
      mount: renderMaterials
    }
  ];
})();
