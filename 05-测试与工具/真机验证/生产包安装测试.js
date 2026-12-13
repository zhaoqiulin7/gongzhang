/* 工账 · 生产交付包真机安装与功能测试（正式包，无 WebView 远程调试）
   用法：
     node 生产包安装测试.js [--apk <生产包路径>] [--no-install] [--shot-dir <目录>]
   原理：
     正式包不开放 WebView 调试（adb install 后 zygote 会报 "cannot load the jdwp agent"），
     因此本脚本走「UI 自动化」通道：
       读界面 → adb shell uiautomator dump 拿 accessibility 树（WebView 内容可见）
       点界面 → adb shell input tap / text / swipe
       截图   → adb exec-out screencap
       崩溃   → adb logcat -b crash + 关键字扫描
   依赖：Node 18+；adb 在 PATH 或 %LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe */
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const PKG = 'com.gongzhang.app';
const ADB = process.env.ADB_PATH || [
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'C:\\Android\\platform-tools\\adb.exe'
].find(p => { try { return p && fs.existsSync(p); } catch (e) { return false; } }) || 'adb';

const argOf = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const shotDir = argOf('--shot-dir', path.join(__dirname, '截图-生产包'));
const apkPath = argOf('--apk', '');
/* 预期版本：默认跟随当前发版号；换包时用 EXPECT_VERSION=1.24.0 覆盖 */
const EXPECT_VERSION = process.env.EXPECT_VERSION || '1.23.0';
const doInstall = !process.argv.includes('--no-install');
fs.mkdirSync(shotDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
function adb(args, opts) {
  return execFileSync(ADB, args, { encoding: 'utf8', timeout: 30000, ...(opts || {}) }).trim();
}
function adbBin(args) {
  return execFileSync(ADB, args, { encoding: 'buffer', timeout: 30000 });
}
const sh = cmd => adb(['shell', cmd]);
/* 不因设备端命令返回非零而抛异常（grep 无匹配时 adb shell 退出码为 1） */
function shSafe(cmd) {
  try {
    return execFileSync(ADB, ['shell', cmd], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
      .replace(/\r/g, '').trim();
  } catch (e) {
    const out = (e.stdout || '').toString();
    return out.replace(/\r/g, '').trim();
  }
}
/* 设备上是否已安装指定包 */
function installed(pkg) {
  return shSafe(`pm list packages | grep ${pkg}`).indexOf(pkg) >= 0;
}

/* ---------- 界面读取 ---------- */
let uiCache = '';
function dumpUI() {
  try {
    shSafe('uiautomator dump /sdcard/gz_ui.xml >/dev/null 2>&1');
    uiCache = shSafe('cat /sdcard/gz_ui.xml');
  } catch (e) {
    uiCache = '';
  }
  return uiCache;
}
function decode(s) {
  return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
/* 解析 accessibility 树里的节点：{text, desc, cls, bounds:{x1,y1,x2,y2}, center:{x,y}, clickable} */
function nodes() {
  const out = [];
  const re = /<node[^>]*?>/g;
  let m;
  while ((m = re.exec(uiCache)) !== null) {
    const tag = m[0];
    const attr = n => {
      const r = new RegExp(n + '="([^"]*)"');
      const x = tag.match(r);
      return x ? decode(x[1]) : '';
    };
    const b = attr('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    const x1 = +b[1], y1 = +b[2], x2 = +b[3], y2 = +b[4];
    if (x2 <= x1 || y2 <= y1) continue;
    out.push({
      text: attr('text'), desc: attr('content-desc'), cls: attr('class'),
      clickable: attr('clickable') === 'true',
      focused: attr('focused') === 'true',
      b: [x1, y1, x2, y2],
      bounds: { x1, y1, x2, y2 },
      center: { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) }
    });
  }
  return out;
}
/* 按文本精确匹配找节点 */
function find(text, idx) {
  const list = nodes().filter(n => n.text === text);
  return list[idx || 0] || null;
}
/* 按文本包含匹配 */
function findLike(frag, idx) {
  const list = nodes().filter(n => (n.text || '').indexOf(frag) >= 0);
  return list[idx || 0] || null;
}
/* 按 content-desc 匹配（WebView 里的图标按钮只有 desc，没有 text） */
function findDesc(frag, idx) {
  const list = nodes().filter(n => (n.desc || '').indexOf(frag) >= 0);
  return list[idx || 0] || null;
}
/* 按 EditText 当前值匹配（输入框的 text 就是它的值） */
function findEditByValue(re) {
  return nodes().filter(n => n.cls === 'android.widget.EditText' && re.test(n.text || ''))[0] || null;
}
/* 页面文本全集（用于断言） */
function pageText() {
  return nodes().map(n => n.text).filter(Boolean).join(' | ');
}

/* ---------- 交互 ---------- */
async function tap(x, y) {
  sh(`input tap ${x} ${y}`);
  await sleep(700);
}
async function tapText(text, idx) {
  dumpUI();
  const n = find(text, idx);
  if (!n) throw new Error('找不到可点文本: ' + text);
  await tap(n.center.x, n.center.y);
  return n;
}
async function tapLike(frag, idx) {
  dumpUI();
  const n = findLike(frag, idx);
  if (!n) throw new Error('找不到可点文本(含): ' + frag);
  await tap(n.center.x, n.center.y);
  return n;
}
async function tapDesc(frag, idx) {
  dumpUI();
  const n = findDesc(frag, idx);
  if (!n) throw new Error('找不到可点按钮(desc含): ' + frag);
  await tap(n.center.x, n.center.y);
  return n;
}
async function inputText(s) {
  sh(`input text "${String(s).replace(/"/g, '\\"').replace(/ /g, '%s')}"`);
  await sleep(500);
}
/* 输入并回读校验：设备输入法可能改写字符（全角连字符、拼音转词），
   回读实际值不一致时直接返回实际值，供调用方判断 */
async function inputTextChecked(boxIndex, s) {
  const before = (() => {
    const list = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
    return list[boxIndex] ? list[boxIndex].text : '';
  })();
  await inputText(s);
  dumpUI();
  const list = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
  const after = list[boxIndex] ? list[boxIndex].text : '';
  return { expected: s, actual: after, matched: after === s, before: before };
}
/* 清空当前聚焦的输入框 */
async function clearInput() {
  sh('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 24; i++) sh('input keyevent 67');
  await sleep(200);
}
async function swipe(x1, y1, x2, y2, ms) {
  sh(`input swipe ${x1} ${y1} ${x2} ${y2} ${ms || 350}`);
  await sleep(800);
}
/* 收起软键盘：先 ESC，再用 BACK（此时仍有输入框聚焦，BACK 只会收键盘不会导航）。
   不能用「点击顶部」的方式——在节点行内编辑态，顶部正好是名称输入框。 */
async function hideKeyboard() {
  sh('input keyevent 111');
  await sleep(600);
  dumpUI();
  if (nodes().some(n => n.focused && n.cls === 'android.widget.EditText')) {
    sh('input keyevent 4');
    await sleep(600);
    dumpUI();
  }
}
/* 安全滚动：先收键盘再滑，避免误触键盘键位 */
async function scrollPage(down) {
  await hideKeyboard();
  if (down === false) await swipe(540, 700, 540, 1700, 400);
  else await swipe(540, 1700, 540, 700, 400);
  await sleep(500);
}
/* 按 label 文案定位其下方、同一水平区间的输入框并填写。
   目标输入框会被滚动到键盘区上方（y < 1050），否则 tap 会落到键盘键位上。 */
async function fillByLabel(labelFrag, value) {
  for (let attempt = 0; attempt < 7; attempt++) {
    dumpUI();
    const label = nodes().filter(n => (n.text || '').indexOf(labelFrag) >= 0)[0];
    if (label) {
      const cand = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1] &&
        n.b[1] >= label.b[3] && Math.min(n.b[2], label.b[2]) - Math.max(n.b[0], label.b[0]) > 0)
        .sort((a, b) => a.b[1] - b.b[1])[0];
      if (cand && cand.b[1] < 1050) {
        await tap(cand.center.x, cand.center.y);
        await sleep(500);
        await clearInput();
        await inputText(value);
        await sleep(300);
        dumpUI();
        const now = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[1] >= label.b[3] &&
          Math.min(n.b[2], label.b[2]) - Math.max(n.b[0], label.b[0]) > 0)
          .sort((a, b) => a.b[1] - b.b[1])[0];
        return { ok: true, expected: value, actual: now ? now.text : '' };
      }
    }
    await scrollPage(true);
  }
  return { ok: false, actual: '未定位到标签「' + labelFrag + '」下的输入框' };
}
/* 填某个 EditText（按当前 UI 树里的序号），返回回读结果 */
async function fillEdit(index, value) {
  dumpUI();
  const list = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
  const e = list[index];
  if (!e) return { ok: false, actual: '' };
  await tap(e.center.x, e.center.y);
  await sleep(500);
  await clearInput();
  const r = await inputTextChecked(index, value);
  return { ok: true, ...r };
}
/* 滚动查找：uiautomator 只返回视口内可见节点，找不到就向上滑 */
async function scrollUntil(text, maxScroll) {
  const max = maxScroll || 6;
  for (let i = 0; i <= max; i++) {
    dumpUI();
    const n = find(text);
    if (n) return n;
    await swipe(540, 1700, 540, 800, 400);
  }
  return null;
}
async function back() {
  sh('input keyevent 4');
  await sleep(800);
}
/* 回到首页：详情页/建档页没有底部 tab，先返回直到出现「首页」tab */
async function ensureHome() {
  for (let i = 0; i < 6; i++) {
    dumpUI();
    if (find('首页') && find('流水') && find('我的')) return true;
    await back();
  }
  dumpUI();
  return !!(find('首页') && find('流水'));
}
/* 确认当前处于首页（返回首页 tab） */
async function goHome() {
  await ensureHome();
  dumpUI();
  if (find('首页')) {
    const n = find('首页');
    await tap(n.center.x, n.center.y);
    await sleep(1200);
    dumpUI();
  }
  return find('今日待办') !== null || /工账/.test(pageText());
}
async function shot(name) {
  const buf = adbBin(['exec-out', 'screencap', '-p']);
  const f = path.join(shotDir, name + '.png');
  fs.writeFileSync(f, buf);
  return f;
}

/* ---------- 崩溃监控 ---------- */
function crashScan() {
  const out = { fatal: [], anr: [], crashBuf: 0, jsError: [] };
  try {
    const cb = adb(['logcat', '-d', '-b', 'crash']);
    out.crashBuf = cb ? cb.split('\n').filter(l => l.trim()).length : 0;
  } catch (e) { /* 无 crash buffer */ }
  try {
    const all = adb(['logcat', '-d']);
    const lines = all.split('\n');
    lines.forEach(l => {
      if (/FATAL EXCEPTION/.test(l)) out.fatal.push(l.trim());
      if (/ANR in com\.gongzhang/.test(l)) out.anr.push(l.trim());
      if (/chromium.*(Uncaught|TypeError|ReferenceError|SyntaxError)/.test(l)) out.jsError.push(l.trim());
    });
  } catch (e) { /* ignore */ }
  return out;
}
function fatalCount() {
  const c = crashScan();
  return c.fatal.length + c.anr.length + c.crashBuf;
}

/* ---------- 用例 ---------- */
const cases = [];
function T(id, name, fn) { cases.push({ id, name, fn }); }

T('P1', '安装流程：全新安装生产包（无残留、版本正确、无 debuggable）', async () => {
  if (installed(PKG)) sh('pm uninstall ' + PKG);
  const absent = installed(PKG) ? 'still-installed' : 'absent';
  /* 推包 + 安装；MIUI 有「USB安装提示」弹窗（7 秒倒计时），需自动点「继续安装」 */
  const remote = '/data/local/tmp/gz_prod.apk';
  adb(['push', apkPath, remote]);
  const child = spawn(ADB, ['shell', 'pm', 'install', '-r', '-g', remote], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', d => out += d.toString());
  child.stderr.on('data', d => out += d.toString());
  let clicked = false;
  for (let i = 0; i < 10; i++) {
    await sleep(1200);
    dumpUI();
    const btn = find('继续安装');
    if (btn) {
      await tap(btn.center.x, btn.center.y);
      clicked = true;
      break;
    }
  }
  /* 等安装进程结束（若已结束则立即返回，避免 Promise 悬空导致进程静默退出） */
  await new Promise(r => {
    if (child.exitCode !== null || child.signalCode !== null) return r();
    const t = setTimeout(r, 60000);
    child.on('close', () => { clearTimeout(t); r(); });
  });
  if (child.exitCode === null) {
    out = await new Promise(r => { child.on('close', () => r(out)); setTimeout(() => r(out), 5000); });
  }
  const res = out.replace(/\r/g, '').trim();
  const pkg = shSafe(`dumpsys package ${PKG} | grep -E "versionName=|flags=\\[" | head -2`);
  await shot('P1-安装完成');
  const ok = res.indexOf('Success') >= 0 && pkg.indexOf('versionName=' + EXPECT_VERSION) >= 0 &&
    pkg.indexOf('DEBUGGABLE') < 0;
  return {
    pass: ok && absent === 'absent',
    actual: `安装输出「${res}」；MIUI确认弹窗自动点击=${clicked ? '是' : '否'}；包信息 ${pkg.replace(/\n/g, ' ')}`,
    expected: `全新安装 Success；版本 ${EXPECT_VERSION}；flags 中无 DEBUGGABLE（生产包特征）`
  };
});

T('P2', '冷启动：进程存活、Activity resumed、无崩溃', async () => {
  adb(['logcat', '-c']);
  sh('am force-stop ' + PKG);
  await sleep(1200);
  sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  await sleep(7000);
  const pid = shSafe('pidof ' + PKG).trim();
  const focus = shSafe('dumpsys window | grep mCurrentFocus').replace(/\r/g, '');
  const act = shSafe('dumpsys activity activities | grep topResumedActivity').replace(/\r/g, '');
  const c = crashScan();
  await shot('P2-冷启动首屏');
  const pass = !!pid && /com\.gongzhang\.app/.test(focus) && /com\.gongzhang\.app/.test(act) &&
    c.fatal.length === 0 && c.anr.length === 0 && c.crashBuf === 0;
  return {
    pass,
    actual: `PID=${pid || '无'}；${focus.trim()}；${act.trim()}；FATAL=${c.fatal.length} ANR=${c.anr.length} crashBuf=${c.crashBuf}`,
    expected: '进程存活、MainActivity 处于 resumed、无 FATAL/ANR、crash buffer 为空'
  };
});

T('P3', '首页渲染与演示数据完整', async () => {
  dumpUI();
  const txt = pageText();
  const hasLogo = txt.indexOf('工账') >= 0;
  const hasBalance = txt.indexOf('199,522.45') >= 0;
  const hasTodo = /今日待办\s*10\s*项|今日待办 10 项/.test(txt) || txt.indexOf('今日待办') >= 0;
  const hasTabs = ['首页', '流水', '项目', '对账', '我的'].every(t => txt.indexOf(t) >= 0);
  await shot('P3-首页');
  return {
    pass: hasLogo && hasBalance && hasTodo && hasTabs,
    actual: `Logo=${hasLogo} 余额199,522.45=${hasBalance} 待办=${hasTodo} 底栏5项=${hasTabs}`,
    expected: '首屏渲染完整：品牌、可用余额、待办、底部 5 个 tab 均可见'
  };
});

T('P4', '项目列表 → 项目详情可打开，核心模块齐全', async () => {
  await ensureHome();
  await tapText('项目');
  await sleep(1000);
  dumpUI();
  const listTxt = pageText();
  const hasProjects = listTxt.indexOf('保利天悦') >= 0;
  const showsContract = /GZ-\d{4}-\d{2}/.test(listTxt);
  await shot('P4-项目列表');
  await tapLike('保利天悦');
  await sleep(1500);
  dumpUI();
  const detTxt = pageText();
  const hasProgress = detTxt.indexOf('工程进度') >= 0;
  const hasContract = /GZ-\d{4}-\d{2}/.test(detTxt);
  await shot('P4-项目详情');
  /* 「节点款项约定」在工程进度模块下方，需要滚动 */
  const agree = await scrollUntil('节点款项约定', 5);
  const hasAgree = !!agree;
  await shot('P4-节点款项约定');
  return {
    pass: hasProjects && hasProgress && hasAgree && hasContract && showsContract,
    actual: `列表含项目=${hasProjects}、列表显示合同编号=${showsContract}；详情含工程进度=${hasProgress} 节点款项约定=${hasAgree} 合同编号=${hasContract}`,
    expected: '项目列表显示合同编号；详情含「工程进度」「节点款项约定」模块与合同编号'
  };
});

T('P5', '工程进度模块可标记完工并退回未开始（1.19.0 核心）', async () => {
  /* 回到详情页顶部 */
  for (let i = 0; i < 6; i++) { await swipe(540, 800, 540, 1800, 350); }
  const btn = await scrollUntil('标记完工', 6);
  if (!btn) {
    return { pass: false, actual: '工程进度模块未找到「标记完工」按钮', expected: '节点行有「标记完工」按钮' };
  }
  await tap(btn.center.x, btn.center.y);
  await sleep(900);
  dumpUI();
  const sheetTxt = pageText();
  const hasConfirm = sheetTxt.indexOf('确认这一期完工') >= 0;
  await shot('P5-完工确认弹层');
  /* 确认弹层里的「标记完工」是第二个同名按钮 */
  const okBtn = find('标记完工', 1) || findDesc('标记完工');
  if (okBtn) await tap(okBtn.center.x, okBtn.center.y);
  await sleep(1400);
  dumpUI();
  const afterDone = pageText();
  const nowDone = afterDone.indexOf('退回未开始') >= 0;
  const hasActual = /实际完成\s*\d{4}-\d{2}-\d{2}/.test(afterDone);
  await shot('P5-已标记完工');
  /* 退回未开始 */
  const backBtn = find('退回未开始');
  if (backBtn) {
    await tap(backBtn.center.x, backBtn.center.y);
    await sleep(900);
    dumpUI();
    const ok2 = find('退回未开始', 1) || findDesc('退回未开始');
    if (ok2) await tap(ok2.center.x, ok2.center.y);
    await sleep(1400);
  }
  dumpUI();
  const afterBack = pageText();
  const backOk = afterBack.indexOf('标记完工') >= 0;
  await shot('P5-已退回未开始');
  return {
    pass: hasConfirm && nowDone && hasActual && backOk,
    actual: `弹层「确认这一期完工」=${hasConfirm}；完工后按钮变「退回未开始」=${nowDone}、显示实际完成日期=${hasActual}；退回后恢复「标记完工」=${backOk}`,
    expected: '工程进度模块内可标记完工（写入实际完成时间）并退回未开始，全程无异常'
  };
});

T('P6', '节点三字段可编辑（名称 / 约定交付时间 / 实际完成时间）', async () => {
  const editBtn = await scrollUntil('编辑', 6);
  if (!editBtn) return { pass: false, actual: '未找到「编辑」按钮', expected: '节点行有编辑入口' };
  await tap(editBtn.center.x, editBtn.center.y);
  await sleep(1100);
  dumpUI();
  const t = pageText();
  const hasNameField = t.indexOf('节点名称') >= 0;
  const hasDue = t.indexOf('约定交付时间') >= 0;
  const hasCompleted = t.indexOf('实际完成时间') >= 0;
  await shot('P6-节点行内编辑');
  /* 改名称：adb input text 不支持非 ASCII，且讯飞输入法会把半角连字符转成全角，
     因此这里只用纯字母数字；EditText 的 text 就是当前值，日期框需排除 */
  const NEW_NAME = 'RENAMEDNODE';
  const edits = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
  const nameBox = edits.find(e => !/^\d{4}-\d{2}-\d{2}$/.test(e.text || ''));
  let renamed = false;
  let actualName = '';
  if (nameBox) {
    await tap(nameBox.center.x, nameBox.center.y);
    await sleep(600);
    await clearInput();
    await inputText(NEW_NAME);
    await sleep(600);
    dumpUI();
    const ed = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
    actualName = ed.length ? ed[0].text : '';
    await shot('P6-改名称后');
    /* 收键盘后再点保存，避免保存按钮被键盘遮挡 */
    await hideKeyboard();
    dumpUI();
    const saveBtn = find('保存');
    if (saveBtn) await tap(saveBtn.center.x, saveBtn.center.y);
    await sleep(1800);
    /* 保存后页面重新渲染并回到顶部，需滚动回节点行才能看到新名称 */
    dumpUI();
    renamed = pageText().indexOf(actualName || NEW_NAME) >= 0;
    if (!renamed) {
      for (let i = 0; i < 6; i++) {
        await scrollPage(true);
        dumpUI();
        if (pageText().indexOf(actualName || NEW_NAME) >= 0) { renamed = true; break; }
      }
    }
  }
  await shot('P6-保存后');
  return {
    pass: hasNameField && hasDue && hasCompleted && renamed,
    actual: `编辑表单含名称=${hasNameField} 约定交付=${hasDue} 实际完成=${hasCompleted}；名称实际输入「${actualName}」保存后生效=${renamed}`,
    expected: '节点行内编辑弹出三个字段，名称改动保存后生效'
  };
});

T('P7', '新建项目建档：工程代码隐藏、合同编号可见可改、负责人为项目负责人', async () => {
  await ensureHome();
  await tapText('项目');
  await sleep(1000);
  await tapDesc('新建项目');
  await sleep(1600);
  dumpUI();
  const t = pageText();
  const hasContractField = t.indexOf('合同编号') >= 0;
  /* 「工程代码」作为独立表单标签出现即视为暴露（hint 说明文字「默认按工程代码规则…」不算） */
  const codeLabel = nodes().filter(n => /^工程代码\s*\*?$/.test((n.text || '').trim()))[0];
  const hasCodeLabel = !!codeLabel;
  const hasManager = t.indexOf('项目负责人') >= 0;
  const hasCrew = t.indexOf('班组') >= 0;
  /* 合同编号输入框应带默认值且符合工程代码同规则；
     若工程代码仍可见可见可编辑，则会出现第二个同格式输入框 */
  const cnoBoxes = nodes().filter(n => n.cls === 'android.widget.EditText' && /^GZ-\d{4}-\d{2}$/.test(n.text || ''));
  const cnoBox = cnoBoxes[0];
  const cnoDefault = cnoBox ? cnoBox.text : '';
  const cnoEditable = cnoBox && cnoBox.b[2] > cnoBox.b[0] && cnoBox.b[1] > 0;
  const onlyOneCodeBox = cnoBoxes.length === 1;
  await shot('P7-新建项目建档');
  return {
    pass: hasContractField && !hasCodeLabel && hasManager && !hasCrew && !!cnoEditable && onlyOneCodeBox,
    actual: `合同编号字段=${hasContractField}（默认「${cnoDefault}」可编辑=${!!cnoEditable}）；工程代码标签=${hasCodeLabel}；同格式可编辑输入框数=${cnoBoxes.length}；项目负责人=${hasManager} 班组字样=${hasCrew}`,
    expected: '建档表单有「合同编号」「项目负责人」；工程代码无独立标签且不可见可编辑；无「班组」字样'
  };
});

T('P8', '合同编号唯一性：先建档占号，再用同一编号建档被拦截并提示占用项目（1.19.0 核心）', async () => {
  /* 说明：设备输入法（讯飞）会把半角连字符转成全角，故用纯字母数字编号做唯一性验证，
     校验逻辑（字符串全等 + 提示占用项目名）与连字符无关 */
  const DUP_NO = 'GZTEST001';
  const NAME_A = 'PRODTESTA';

  /* —— 第一步：用 DUP_NO 建档成功 —— */
  await ensureHome();
  await tapText('项目');
  await sleep(1000);
  await tapDesc('新建项目');
  await sleep(1600);
  /* 按 label 定位填写各必填项（目标框会被滚到键盘区上方，避免 tap 落到键盘） */
  const fills = [];
  fills.push(await fillByLabel('项目全称', NAME_A));
  fills.push(await fillByLabel('合同编号', DUP_NO));
  fills.push(await fillByLabel('业主姓名', 'OWNER'));
  fills.push(await fillByLabel('联系电话', '13800000000'));
  fills.push(await fillByLabel('装修合同签约总金额', '500000'));
  await hideKeyboard();
  await shot('P8-第一步填写建档');
  dumpUI();
  /* 回读合同编号的实际值（输入法可能改写），后续两步用同一个实际值 */
  const actualNo = (() => {
    const label = nodes().filter(n => (n.text || '').indexOf('合同编号') >= 0)[0];
    if (!label) return '';
    const cand = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[1] >= label.b[3] &&
      Math.min(n.b[2], label.b[2]) - Math.max(n.b[0], label.b[0]) > 0).sort((a, b) => a.b[1] - b.b[1])[0];
    return cand ? cand.text : '';
  })();
  const saveBtn = find('确认建档并保存') || find('保存');
  if (!saveBtn) return { pass: false, actual: '未找到「确认建档并保存」按钮', expected: '可保存建档' };
  await tap(saveBtn.center.x, saveBtn.center.y);
  await sleep(2400);
  dumpUI();
  const toastTxt = pageText();
  await shot('P8-第一步建档结果');
  /* 回项目列表核对是否真的建档成功（列表里应出现该合同编号） */
  await ensureHome();
  await tapText('项目');
  await sleep(1400);
  dumpUI();
  const created = nodes().filter(n => n.text === (actualNo || DUP_NO)).length === 1;
  const createdName = nodes().filter(n => n.text === NAME_A).length;

  /* —— 第二步：再建档用同一编号，应提示占用项目并被拦截 —— */
  await ensureHome();
  await tapText('项目');
  await sleep(1000);
  await tapDesc('新建项目');
  await sleep(1600);
  await fillByLabel('合同编号', actualNo || DUP_NO);
  await sleep(400);
  /* 点「项目全称」输入框切换焦点，触发合同编号的失焦唯一性校验 */
  dumpUI();
  const nameLabel = nodes().filter(n => (n.text || '').indexOf('项目全称') >= 0)[0];
  if (nameLabel) {
    const nb = nodes().filter(n => n.cls === 'android.widget.EditText' && n.b[1] >= nameLabel.b[3] &&
      Math.min(n.b[2], nameLabel.b[2]) - Math.max(n.b[0], nameLabel.b[0]) > 0)
      .sort((a, b) => a.b[1] - b.b[1])[0];
    if (nb) await tap(nb.center.x, nb.center.y);
  }
  await sleep(1800);
  dumpUI();
  const t = pageText();
  const dupMsg = /已被.+项目使用/.test(t);
  const snippet = (t.match(/该合同编号已被[^|]{0,40}/) || [''])[0];
  await shot('P8-合同编号重复提示');
  /* 回项目列表核对：同编号项目应只有 1 个 */
  await ensureHome();
  await tapText('项目');
  await sleep(1400);
  dumpUI();
  const key = actualNo || DUP_NO;
  const dupCount = nodes().filter(n => n.text === key).length;
  return {
    pass: dupMsg && created && dupCount === 1,
    actual: `合同编号实际值「${key}」；第一步建档成功=${created}（列表命中 ${createdName}）；第二步重复提示=${dupMsg}「${snippet}」；列表中该编号项目数=${dupCount}`,
    expected: '同一合同编号只能建一次；重复时提示「该合同编号已被 X 项目使用」并拦截保存'
  };
});

T('P9', '流水页与对账页可打开且有数据', async () => {
  await ensureHome();
  await tapText('流水');
  await sleep(1400);
  dumpUI();
  const ledgerTxt = pageText();
  const hasLedger = /流水|本月|全部/.test(ledgerTxt);
  const hasAmount = /¥|元/.test(ledgerTxt);
  await shot('P9-流水页');
  await ensureHome();
  await tapText('对账');
  await sleep(1400);
  dumpUI();
  const reconTxt = pageText();
  const hasRecon = /对账|待付|待收/.test(reconTxt);
  await shot('P9-对账页');
  return {
    pass: hasLedger && hasAmount && hasRecon,
    actual: `流水页内容=${hasLedger} 含金额=${hasAmount}；对账页内容=${hasRecon}`,
    expected: '流水页与对账页均可打开且有内容'
  };
});

T('P10', '我的页：档案信息与备份入口可见', async () => {
  await ensureHome();
  await tapText('我的');
  await sleep(1400);
  dumpUI();
  const t = pageText();
  const hasProfile = t.indexOf('陈工长') >= 0;
  const hasBackup = t.indexOf('备份') >= 0 || t.indexOf('数据安全') >= 0;
  await shot('P10-我的页');
  return {
    pass: hasProfile && hasBackup,
    actual: `档案信息=${hasProfile} 备份/数据安全入口=${hasBackup}`,
    expected: '我的页正常渲染，含账户信息与备份入口'
  };
});

T('P11', '冷启动持久化：杀进程重启后数据仍在（SQLite 真值不被旧副本覆盖）', async () => {
  const onHome = await goHome();
  dumpUI();
  const balBefore = (pageText().match(/¥[\d,]+\.\d{2}/) || [''])[0];
  const todoBefore = /今日待办\s*\d+\s*项/.exec(pageText());
  /* 杀进程冷启动 */
  sh('am force-stop ' + PKG);
  await sleep(1800);
  sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  await sleep(8000);
  dumpUI();
  const balAfter = (pageText().match(/¥[\d,]+\.\d{2}/) || [''])[0];
  const todoAfter = /今日待办\s*\d+\s*项/.exec(pageText());
  const c = crashScan();
  await shot('P11-重启后首页');
  const pass = onHome && !!balBefore && balBefore === balAfter && !!todoBefore && !!todoAfter &&
    todoBefore[0] === todoAfter[0] && c.fatal.length === 0 && c.crashBuf === 0;
  return {
    pass,
    actual: `在首页=${onHome}；重启前「${balBefore}」/「${todoBefore ? todoBefore[0] : ''}」→ 重启后「${balAfter}」/「${todoAfter ? todoAfter[0] : ''}」；FATAL=${c.fatal.length} crashBuf=${c.crashBuf}`,
    expected: '杀进程冷启动后首页余额与待办数与重启前一致，无崩溃'
  };
});

T('P12', '全程无崩溃与异常提示汇总', async () => {
  const c = crashScan();
  const jsErr = c.jsError.length;
  await shot('P12-最终状态');
  return {
    pass: c.fatal.length === 0 && c.anr.length === 0 && c.crashBuf === 0 && jsErr === 0,
    actual: `FATAL=${c.fatal.length} ANR=${c.anr.length} crashBuffer行=${c.crashBuf} WebView JS 错误=${jsErr}`,
    expected: '全程 0 崩溃、0 ANR、0 WebView JS 异常'
  };
});

/* ---------- 执行 ---------- */
(async () => {
  console.log('设备: ' + (sh('getprop ro.product.model').trim()) + ' / Android ' +
    sh('getprop ro.build.version.release').trim() + ' (SDK ' + sh('getprop ro.build.version.sdk').trim() + ')');
  console.log('包名: ' + PKG + '  |  安装流程: ' + (doInstall ? '执行' : '跳过（--no-install）'));
  if (doInstall && !apkPath) {
    console.error('缺少 --apk 参数，指定生产交付包路径');
    process.exit(2);
  }
  const results = [];
  for (const c of cases) {
    let r;
    const t0 = Date.now();
    try { r = await c.fn(); } catch (e) { r = { pass: false, actual: '异常: ' + e.message, expected: '正常执行' }; }
    r.durationMs = Date.now() - t0;
    results.push({ id: c.id, name: c.name, ...r });
    console.log((r.pass ? '  PASS  ' : '  FAIL  ') + c.id + ' ' + c.name + '  |  ' + r.actual);
  }
  fs.writeFileSync(path.join(__dirname, '生产包测试结果.json'),
    JSON.stringify({
      device: {
        model: sh('getprop ro.product.model').trim(),
        brand: sh('getprop ro.product.brand').trim(),
        android: sh('getprop ro.build.version.release').trim(),
        sdk: sh('getprop ro.build.version.sdk').trim(),
        build: sh('getprop ro.build.display.id').trim(),
        serial: sh('getprop ro.serialno').trim(),
        abi: sh('getprop ro.product.cpu.abi').trim()
      },
      apk: apkPath ? path.basename(apkPath) : '(未安装)',
      testedAt: new Date().toISOString(),
      results,
      finalCrashScan: crashScan()
    }, null, 2));
  const pass = results.filter(r => r.pass).length;
  console.log('\n通过 ' + pass + ' / ' + results.length);
  console.log('截图目录: ' + shotDir);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('驱动异常:', e); process.exit(2); });
