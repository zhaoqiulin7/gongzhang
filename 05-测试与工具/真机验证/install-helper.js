/* GZ-RB-027 真机安装助手：处理 MIUI「USB安装提示」弹窗（7 秒倒计时）
   用法：node install-helper.js <apk 本地路径> */
const { execFileSync, spawn } = require('child_process');
const path = require('path');
const os = require('os');

const ADB = path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe');
const apk = process.argv[2];
if (!apk) { console.error('用法: node install-helper.js <apk>'); process.exit(1); }

function adb(args, opts = {}) {
  return execFileSync(ADB, args, { encoding: 'utf8', timeout: 60000, ...opts });
}
function sleep(ms) { execFileSync(process.execPath, ['-e', `setTimeout(()=>{},${ms})`]); }

console.log('== 卸载旧包 ==');
try { console.log(adb(['uninstall', 'com.gongzhang.app']).trim()); } catch (e) {}

console.log('== 推包 ==');
console.log(adb(['push', apk, '/data/local/tmp/gz1200.apk']).trim());

console.log('== 安装（自动处理 MIUI 弹窗）==');
const child = spawn(ADB, ['shell', 'pm', 'install', '-r', '-g', '/data/local/tmp/gz1200.apk'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', d => { out += d.toString(); });
child.stderr.on('data', d => { out += d.toString(); });

let done = false;
child.on('exit', () => {
  done = true;
  const ok = /Success/.test(out);
  console.log(out.trim());
  console.log(ok ? '安装成功' : '安装失败');
  process.exit(ok ? 0 : 1);
});

/* 轮询弹窗：出现「继续安装」就点掉 */
const timer = setInterval(() => {
  if (done) { clearInterval(timer); return; }
  try {
    const xml = adb(['shell', 'uiautomator', 'dump', '/sdcard/gz-install.xml'], { timeout: 15000 });
    if (!/dumped to/.test(xml)) return;
    const content = adb(['shell', 'cat', '/sdcard/gz-install.xml'], { timeout: 15000 });
    const m = content.match(/text="继续安装"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
      || content.match(/content-desc="继续安装"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (m) {
      const x = Math.round((parseInt(m[1]) + parseInt(m[3])) / 2);
      const y = Math.round((parseInt(m[2]) + parseInt(m[4])) / 2);
      console.log(`检测到「继续安装」，点击 (${x},${y})`);
      try { adb(['shell', 'input', 'tap', String(x), String(y)]); } catch (e) {}
    }
  } catch (e) { /* dump 未就绪，忽略 */ }
}, 1200);
