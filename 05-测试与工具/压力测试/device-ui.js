/* 工账 · 真机 UI 自动化小工具（仅用 adb，不依赖 Appium）
   用法：node device-ui.js <serial> <command> [...]
   命令：
     dump                       打印当前可点击节点（text/desc + bounds）
     tap "<文本>"               按文本精确点击（取 bounds 中心）
     wait "<文本>" [超时ms]      等待文本出现
     text                       打印当前页面所有非空文本
   说明：WebView 已开启无障碍文本，因此可以直接按中文文案定位控件。 */
'use strict';
const { execFileSync } = require('child_process');
const os = require('os');
const path = require('path');

const ADB = process.env.ADB_PATH || path.join(os.homedir(), 'AppData/Local/Android/Sdk/platform-tools/adb.exe');
const serial = process.argv[2];
const cmd = process.argv[3];
const arg1 = process.argv[4];
const arg2 = process.argv[5];

function adb(args, opts = {}) {
  return execFileSync(ADB, ['-s', serial, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}
function dumpXml() {
  try { adb(['shell', 'uiautomator', 'dump', '/sdcard/ui.xml']); } catch (e) { /* 偶发失败重试一次 */ }
  return adb(['shell', 'cat', '/sdcard/ui.xml']);
}
function nodes(xml) {
  const out = [];
  const re = /<node\b([^>]*)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const get = (k) => {
      const r = new RegExp(k + '="([^"]*)"').exec(attrs);
      return r ? r[1] : '';
    };
    const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(attrs);
    if (!b) continue;
    out.push({
      text: get('text'),
      desc: get('content-desc'),
      cls: get('class'),
      clickable: get('clickable') === 'true',
      x1: +b[1], y1: +b[2], x2: +b[3], y2: +b[4]
    });
  }
  return out;
}
function tapNode(n) {
  const x = Math.round((n.x1 + n.x2) / 2);
  const y = Math.round((n.y1 + n.y2) / 2);
  adb(['shell', 'input', 'tap', String(x), String(y)]);
  return { x, y };
}
function find(list, needle, exact) {
  return list.filter(n => {
    const t = n.text || n.desc || '';
    return exact ? t === needle : t.includes(needle);
  });
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {
  if (cmd === 'dump') {
    const list = nodes(dumpXml()).filter(n => n.clickable && (n.text || n.desc));
    list.forEach(n => console.log(`"${n.text || n.desc}"  [${n.x1},${n.y1}][${n.x2},${n.y2}]`));
  } else if (cmd === 'text') {
    nodes(dumpXml()).filter(n => n.text).forEach(n => console.log(n.text));
  } else if (cmd === 'tap') {
    const list = nodes(dumpXml());
    const hit = find(list, arg1, false).filter(n => n.clickable).pop() || find(list, arg1, false)[0];
    if (!hit) { console.error('NOT_FOUND: ' + arg1); process.exit(2); }
    const p = tapNode(hit);
    console.log(`tapped "${hit.text}" at ${p.x},${p.y}`);
  } else if (cmd === 'tapdrawer') {
    /* 点左上角汉堡打开抽屉，再点抽屉内（y>500）的目标项 */
    adb(['shell', 'input', 'tap', '77', '156']);
    await sleep(1000);
    const list = nodes(dumpXml());
    const hit = find(list, arg1, false).filter(n => n.y1 > 500).pop();
    if (!hit) { console.error('NOT_FOUND_IN_DRAWER: ' + arg1); process.exit(2); }
    const p = tapNode(hit);
    console.log(`tapped drawer "${hit.text}" at ${p.x},${p.y}`);
  } else if (cmd === 'tapvisible') {
    /* 在可滚动列表中把目标滚到视口内再点击，避免坐标落在屏幕外 */
    let done = false;
    for (let i = 0; i < 10 && !done; i++) {
      const all = nodes(dumpXml());
      /* 只用文件名的 text 命中；跳过右侧「预览」按钮（其 content-desc 也含文件名） */
      let hits = all.filter(n => n.text && n.text.includes(arg1));
      if (!hits.length) hits = all.filter(n => n.desc && n.desc.includes(arg1) && !n.desc.startsWith('预览'));
      const vis = hits.find(n => n.y1 >= 200 && n.y2 <= 2100);
      if (vis) {
        const p = tapNode(vis);
        console.log(`tapped "${vis.text}" at ${p.x},${p.y} (try ${i + 1})`);
        done = true;
        break;
      }
      const any = hits[0];
      if (any) {
        /* 目标在视口外：根据方向滚动 */
        const up = any.y2 > 2100;
        adb(['shell', 'input', 'swipe', '540', up ? '1800' : '800', '540', up ? '900' : '1800', '300']);
      } else {
        adb(['shell', 'input', 'swipe', '540', '1800', '540', '900', '300']);
      }
      await sleep(700);
    }
    if (!done) { console.error('NOT_VISIBLE: ' + arg1); process.exit(2); }
  } else if (cmd === 'wait') {
    const timeout = parseInt(arg2 || '15000', 10);
    const t0 = Date.now();
    let last = '';
    while (Date.now() - t0 < timeout) {
      const list = nodes(dumpXml());
      const hit = find(list, arg1, false)[0];
      if (hit) { console.log(`found "${arg1}" after ${Date.now() - t0}ms`); return; }
      last = list.map(n => n.text).filter(Boolean).slice(0, 6).join(' | ');
      await sleep(400);
    }
    console.error(`TIMEOUT waiting "${arg1}". Last texts: ${last}`);
    process.exit(3);
  } else {
    console.error('unknown command');
    process.exit(1);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
