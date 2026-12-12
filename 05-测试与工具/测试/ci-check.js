#!/usr/bin/env node
'use strict';
/* 跨平台交付线门禁。
   归档按类型分目录后 app/tests/tools/android 不再同级；本脚本在临时目录还原原始布局，
   再跑口径单测、UI 冒烟基线与 Python 静态校验。原始脚本不做任何修改。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const WORK = path.join(os.tmpdir(), 'gz-ci-check');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const SKIP_PY = process.env.SKIP_PYTHON === '1';

function copy(relFrom, relTo) {
  const from = path.join(ROOT, relFrom);
  const to = path.join(WORK, relTo);
  if (!fs.existsSync(from)) throw new Error('缺少归档目录: ' + relFrom);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, force: true });
}

function run(label, cmd, args, cwd) {
  console.log('\n=== ' + label + ' ===');
  const r = cp.spawnSync(cmd, args, {
    cwd: cwd || WORK,
    stdio: 'inherit'
  });
  if (r.error) throw new Error(label + ' 无法启动: ' + r.error.message);
  if (r.status !== 0) throw new Error(label + ' 失败 (exit ' + r.status + ')');
}

try {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });

  copy('03-源码/交付版-WebView/app', 'app');
  copy('05-测试与工具/测试', 'tests');
  copy('05-测试与工具/构建脚本', 'tools');
  copy('03-源码/原生外壳-Compose', 'android');
  copy('03-源码/原生内核-KMP', 'shared');
  copy('05-测试与工具/质量门禁', 'android/tools');
  copy('01-文档/架构文档', 'docs/architecture');
  copy('02-设计/设计稿', 'design');

  run('口径单测', process.execPath, ['tests/domain.test.js']);
  run('持久化适配层单测', process.execPath, ['tests/db.test.js']);
  run('备份加密与导入校验单测', process.execPath, ['tests/backup.test.js']);
  run('账本锁屏单测（GZ-RB-027）', process.execPath, ['tests/lock.test.js']);
  run('现场记事与账目关联单测（GZ-RB-052）', process.execPath, ['tests/memo.test.js']);
  run('UI 冒烟基线', process.execPath, [path.join(ROOT, '05-测试与工具/测试/smoke-ui.js')], ROOT);

  if (SKIP_PY) {
    console.log('\n(SKIP_PYTHON=1) 已跳过 Python 静态校验');
  } else {
    run('shared 纯度检查', PY, ['android/tools/check_purity.py']);
    run('schema 对照（19 表 / 9 视图）', PY, ['android/tools/check_schema.py']);
    // verify_demo_data.py 校验的是结算单付款前的旧金额口径（186,050），已作废。
    // 权威口径由 tests/domain.test.js 的 89 项断言覆盖，脚本仅作历史档案保留。
  }

  console.log('\n交付线门禁全部通过');
} catch (e) {
  console.error('\n交付线门禁失败：' + e.message);
  process.exit(1);
}
