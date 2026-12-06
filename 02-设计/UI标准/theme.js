/* 工账 · 主题前置：同步执行，避免深色模式闪白
   优先读地址参数（?theme=dark / ?wall=1 / ?privacy=1），其次读本地保存 */
(function () {
  var r = document.documentElement;
  function g(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  var q = {};
  try {
    new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; });
  } catch (e) {}
  var dark = q.theme ? q.theme === 'dark' : g('gz.theme', 'light') === 'dark';
  var wall = q.wall ? q.wall === '1' : g('gz.wall', false);
  var priv = q.privacy ? q.privacy === '1' : g('gz.privacy', false);
  /* data-pin="fixed" 的页面（登录 / 锁屏）保持自己的固定底色，不套深色与强光 */
  var pinned = r.getAttribute('data-pin') === 'fixed';
  if (!pinned) {
    if (dark) r.setAttribute('data-theme', 'dark');
    if (wall) r.setAttribute('data-wall', '1');
  }
  if (priv) r.setAttribute('data-privacy', '1');
})();
