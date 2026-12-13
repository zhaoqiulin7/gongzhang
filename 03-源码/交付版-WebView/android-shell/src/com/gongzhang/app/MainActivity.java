package com.gongzhang.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.pdf.PdfDocument;
import android.util.DisplayMetrics;
import android.view.View;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.app.KeyguardManager;
import android.os.CancellationSignal;
import android.os.Environment;
import android.provider.MediaStore;
import android.app.AlarmManager;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** 工账 · Android WebView 外壳：加载 assets/app，提供文件保存与导入选择。 */
public class MainActivity extends Activity {
    private WebView web;
    /* GZ-RB-041：离屏打印用 WebView（加载结算单专用 HTML 后交给系统打印服务） */
    private WebView printWeb;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int REQ_FILE = 1001;
    /* GZ-RB-027 系统锁屏凭据确认（API 21–29 走 KeyguardManager 界面） */
    private static final int REQ_CREDENTIAL = 1002;
    private boolean pendingCredential = false;
    private boolean pickingFile = false;
    private long lastBackAt = 0;
    private static final int REQ_NOTIFY_PERM = 1003;

    void setPendingCredential(boolean v) { pendingCredential = v; }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        getWindow().setStatusBarColor(0xFF1E4A38);
        getWindow().setNavigationBarColor(0xFF1E4A38);

        web = new WebView(this);
        web.setBackgroundColor(0xFFF5EFE3);
        /* 真机自动化测试用：仅当本包被标记为 debuggable 时开放 WebView 远程调试，
           正式包（含发布签名包）不开放，避免线上可通过 USB 读取账本数据。
           回滚：删除本段即可。 */
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        /* Android 15+ 强制 edge-to-edge：底部内边距交给原生，顶部由页面状态栏占位（--statusbar-h）预留。
           GZ-RB-034：软键盘弹出时 windowSoftInputMode=adjustResize 在 edge-to-edge 下不生效，
           必须把 IME 高度也计入底部内边距，WebView 视口才会收缩，输入框/弹层才不会被键盘盖住。 */
        if (Build.VERSION.SDK_INT >= 35) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().getDecorView().setBackgroundColor(0xFF1E4A38);
            /* edge-to-edge 下 adjustResize 会吞掉 IME inset，改为自己处理 */
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
                    | WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED);
            getWindow().getDecorView().setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                    Insets ime = insets.getInsets(WindowInsets.Type.ime());
                    web.setPadding(0, 0, 0, Math.max(bars.bottom, ime.bottom));
                    return insets;
                }
            });
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.addJavascriptInterface(new DbBridge(this), "GzDb");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null && (url.startsWith("tel:") || url.startsWith("mailto:"))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                /* GZ-RB-035：选照片会触发 onPause/onResume，不能被当成「离开应用」而重新上锁 */
                pickingFile = true;
                try {
                    String[] accept = params == null ? null : params.getAcceptTypes();
                    boolean image = accept != null && accept.length > 0 && accept[0].indexOf("image") >= 0;
                    /* GZ-RB-018c Android 13+ 直接调起系统照片选择器，支持一次多选（最多 9 张）。
                       回滚：删除本段，恢复使用 ACTION_GET_CONTENT 选择器。 */
                    if (image && Build.VERSION.SDK_INT >= 33) {
                        try {
                            Intent pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
                            pick.setType("image/*");
                            pick.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 9);
                            startActivityForResult(pick, REQ_FILE);
                            return true;
                        } catch (Exception ignore) { /* 设备不支持时回退 */ }
                    }
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(image ? "image/*" : "*/*");
                    /* GZ-RB-018b 与页面 multiple 对齐：允许一次选多张；回滚：删除 EXTRA_ALLOW_MULTIPLE */
                    boolean multi = params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi);
                    startActivityForResult(Intent.createChooser(i, image ? "选择照片" : "选择备份文件"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
        /* GZ-RB-044：冷启动启动页。仅进程首次创建时展示 1.2s（等首页渲染，最多 3s），
           自动淡出进入首页，无跳过按钮；温启动（onResume）不会重复展示。 */
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFFF5EFE3);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        ImageView splash = new ImageView(this);
        int splashRes = getResources().getIdentifier("splash_logo", "drawable", getPackageName());
        if (splashRes > 0) splash.setImageResource(splashRes);
        splash.setScaleType(ImageView.ScaleType.FIT_CENTER);
        splash.setBackgroundColor(0xFFF5EFE3);
        int sidePad = Math.round(getResources().getDisplayMetrics().widthPixels * 0.10f);
        splash.setPadding(sidePad, 0, sidePad, 0);
        root.addView(splash, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        final long splashStart = System.currentTimeMillis();
        root.postDelayed(new Runnable() {
            @Override public void run() {
                long elapsed = System.currentTimeMillis() - splashStart;
                if (web != null && web.getProgress() < 100 && elapsed < 3000) {
                    root.postDelayed(this, 150);
                    return;
                }
                splash.animate().alpha(0f).setDuration(220).withEndAction(new Runnable() {
                    @Override public void run() { root.removeView(splash); }
                });
            }
        }, 1200);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override public void onBackInvoked() { onBackPressed(); }
                });
        }
        web.loadUrl("file:///android_asset/app/index.html");
        openRouteFromIntent(getIntent());
        requestNotifyOnce();
    }

    /* Android 13+ 通知权限默认不授予：首次启动就向系统申请一次，
       否则到点提醒与常驻守护都会被系统静默丢掉。只问一次，拒绝后可去设置里开。 */
    private void requestNotifyOnce() {
        if (Build.VERSION.SDK_INT < 33 || TodoNotify.hasPermission(this)) return;
        SharedPreferences sp = getSharedPreferences("gz_flags", MODE_PRIVATE);
        if (sp.getBoolean("notifyAsked", false)) return;
        sp.edit().putBoolean("notifyAsked", true).apply();
        try {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, REQ_NOTIFY_PERM);
                }
            });
        } catch (Exception ignored) {}
    }

    private void openRouteFromIntent(Intent intent) {
        if (intent == null || web == null) return;
        final String route = intent.getStringExtra("gz_route");
        if (route == null || route.length() == 0) return;
        final String safe = route.replace("\\", "\\\\").replace("'", "\\'");
        web.postDelayed(new Runnable() {
            @Override public void run() {
                web.evaluateJavascript("(function(){try{location.hash='" + safe + "'}catch(e){}})()", null);
            }
        }, 900);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openRouteFromIntent(intent);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIFY_PERM) {
            boolean ok = grantResults.length > 0
                    && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            evaluate("GZ.onNotifyPermission&&GZ.onNotifyPermission(" + ok + ")");
            if (ok) {
                TodoNotify.schedule(this);
                try { MemoAlarms.syncAll(this); } catch (Exception ignored) {}
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){try{return (window.GZ&&GZ.back)?(GZ.back()?'1':'0'):'0'}catch(e){return '0'}})()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if (!"\"1\"".equals(v)) {
                    if (web.canGoBack()) { web.goBack(); return; }
                    /* 首页再按一次才退出（GZ-RB-021） */
                    long now = System.currentTimeMillis();
                    if (now - lastBackAt < 2000) { finish(); }
                    else { lastBackAt = now; toast("再按一次退出"); }
                }
            }
        });
    }

    @Override
    protected void onDestroy() {
        /* GZ-RB-041：离屏打印 WebView 随 Activity 释放，避免泄漏 */
        if (printWeb != null) {
            try { ((FrameLayout) findViewById(android.R.id.content)).removeView(printWeb); } catch (Exception e) {}
            try { printWeb.destroy(); } catch (Exception e) {}
            printWeb = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        /* GZ-RB-027 系统锁屏凭据确认结果（API 21–29 路径） */
        if (requestCode == REQ_CREDENTIAL) {
            if (pendingCredential) {
                pendingCredential = false;
                if (resultCode == RESULT_OK) evaluate("GZ.onDeviceCredential('ok')");
                else if (resultCode == RESULT_CANCELED) evaluate("GZ.onDeviceCredential('cancel')");
                else evaluate("GZ.onDeviceCredential('error')");
            }
            return;
        }
        if (requestCode == REQ_FILE && filePathCallback != null) {
            pickingFile = false;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                /* GZ-RB-018b 多选结果逐个回传；回滚：恢复仅取 data.getData() */
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int k = 0; k < n; k++) result[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[]{ data.getData() };
                }
            }
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* GZ-RB-027 / GZ-RB-035 前后台切换：离开时记录时刻，回前台由 JS 判断是否超时上锁。
       选照片（pickingFile）会触发 onPause/onResume，不算「真正离开」，不参与上锁。
       回滚：删除 onPause 与 pickingFile 判断，恢复只看 onResume 的旧实现。 */
    @Override
    protected void onPause() {
        super.onPause();
        if (!pickingFile && web != null) {
            web.evaluateJavascript(
                "(function(){try{if(window.GZ&&GZ.onAppPause)GZ.onAppPause()}catch(e){}})()", null);
        }
    }

    /* GZ-RB-027 应用回前台：通知 JS 检查是否需要重新上锁（离开超过 60 秒需重新验证）。 */
    @Override
    protected void onResume() {
        super.onResume();
        if (filePathCallback == null) pickingFile = false;
        /* 提醒守护：有未到点提醒时保持常驻；回来时顺便刷新「下一条」文案 */
        try { MemoGuardService.sync(this); } catch (Exception ignored) {}
        if (!pickingFile && web != null) {
            web.evaluateJavascript(
                "(function(){try{if(window.GZ&&GZ.onAppResume)GZ.onAppResume()}catch(e){}})()", null);
        }
    }

    private class Bridge {
        /** WebView 91 / Android 9 下 matchMedia 不反映 cmd uimode night，回退读取系统 uiMode。 */
        @JavascriptInterface
        public boolean isSystemDark() {
            int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return night == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public String saveFile(String name, String base64, String mime) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                    v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri != null) {
                        OutputStream os = getContentResolver().openOutputStream(uri);
                        os.write(bytes);
                        os.close();
                        ContentValues done = new ContentValues();
                        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        getContentResolver().update(uri, done, null, null);
                        toast("已保存到「下载」：" + name);
                        return "下载/" + name;
                    }
                }
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = getFilesDir();
                File f = new File(dir, name);
                FileOutputStream os = new FileOutputStream(f);
                os.write(bytes);
                os.close();
                toast("已保存：" + f.getAbsolutePath());
                return f.getAbsolutePath();
            } catch (Exception e) {
                toast("保存失败：" + e.getMessage());
                return "";
            }
        }

        /** 生物识别（指纹/面容）是否可用。GZ-RB-027 后锁屏主通道是 requestDeviceCredential，
            本接口保留给「是否支持生物识别」的能力探测（如设置页提示用）。 */
        @JavascriptInterface
        public boolean biometricAvailable() {
            if (Build.VERSION.SDK_INT < 29) return false;
            try {
                BiometricManager bm = getSystemService(BiometricManager.class);
                return bm != null && bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL) == BiometricManager.BIOMETRIC_SUCCESS;
            } catch (Exception e) { return false; }
        }

        /* GZ-RB-027 账本锁屏：系统凭据验证
           —— 工账默认用手机系统锁屏（指纹/面容/图案/PIN/密码）解锁。
           本外壳只把「验证通过 / 失败 / 取消 / 系统锁定」四种结果回传 WebView，
           绝不把系统密码明文交给 JS。
           回滚：删除本段与 requestDeviceCredential / deviceSecure / lockoutRemaining。 */
        @JavascriptInterface
        public boolean deviceSecure() {
            try {
                KeyguardManager km = getSystemService(KeyguardManager.class);
                return km != null && km.isDeviceSecure();
            } catch (Exception e) { return false; }
        }

        /* 系统生物识别被锁定后的剩余秒数（0 表示未锁定）。
           注意：LockoutManager 是 @SystemApi，普通应用不可用，故此处返回 0，
           实际锁定状态由 BiometricPrompt 的 BIOMETRIC_ERROR_LOCKOUT 错误码判定。 */
        @JavascriptInterface
        public int lockoutRemaining() {
            return 0;
        }

        /* 拉起系统锁屏凭据确认：
           API 30+ 用 BiometricPrompt 的 DEVICE_CREDENTIAL（指纹与系统密码同一入口）；
           API 21–29 用 KeyguardManager.createConfirmDeviceCredentialIntent（系统确认界面）。
           回传 GZ.onDeviceCredential('ok'|'cancel'|'error'|'lockout')。 */
        @JavascriptInterface
        public void requestDeviceCredential() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        if (!deviceSecure()) { evaluate("GZ.onDeviceCredential('error')"); return; }
                        if (Build.VERSION.SDK_INT >= 30) {
                            BiometricPrompt.Builder b = new BiometricPrompt.Builder(MainActivity.this)
                                .setTitle("解锁工账")
                                .setSubtitle("验证指纹、面容或手机锁屏密码")
                                .setAllowedAuthenticators(
                                    BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
                            BiometricPrompt prompt = b.build();
                            prompt.authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                    evaluate("GZ.onDeviceCredential('ok')");
                                }
                                @Override public void onAuthenticationError(int code, CharSequence msg) {
                                    if (code == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT
                                            || code == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT) {
                                        evaluate("GZ.onDeviceCredential('lockout')");
                                    } else if (code == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED
                                            || code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED) {
                                        /* 用户主动取消不算失败（API 30+ 用 DEVICE_CREDENTIAL 时无负按钮） */
                                        evaluate("GZ.onDeviceCredential('cancel')");
                                    } else {
                                        evaluate("GZ.onDeviceCredential('error')");
                                    }
                                }
                                @Override public void onAuthenticationFailed() { }
                            });
                            return;
                        }
                        /* API 21–29：系统锁屏凭据确认界面 */
                        KeyguardManager km = getSystemService(KeyguardManager.class);
                        if (km == null) { evaluate("GZ.onDeviceCredential('error')"); return; }
                        Intent intent = km.createConfirmDeviceCredentialIntent("解锁工账", "验证手机锁屏密码");
                        if (intent == null) { evaluate("GZ.onDeviceCredential('error')"); return; }
                        MainActivity.this.setPendingCredential(true);
                        startActivityForResult(intent, REQ_CREDENTIAL);                    } catch (Exception e) {
                        evaluate("GZ.onDeviceCredential('error')");
                    }
                }
            });
        }

        /* GZ-RB-027：原 requestBiometric（纯生物识别）已被 requestDeviceCredential 取代，
           JS 侧不再有 GZ.onBiometric 接收方，故移除，避免两套验证入口并存。
           回滚：恢复本方法并在 auth.js 补回 onBiometric。 */

        @JavascriptInterface
        public void setStatusBar(final String hex, final boolean darkIcons) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        getWindow().setStatusBarColor(Color.parseColor(hex));
                        View dv = getWindow().getDecorView();
                        int flags = dv.getSystemUiVisibility();
                        if (darkIcons) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        dv.setSystemUiVisibility(flags);
                    } catch (Exception e) { }
                }
            });
        }

        @JavascriptInterface
        public void toastMsg(String msg) { toast(msg); }

        /* 凭证附件：存应用私有 files/attachments/yyyy/MM/<uuid>.jpg，DB 只存 file: 相对路径 */
        @JavascriptInterface
        public String saveAttachment(String b64, String ext) {
            try {
                byte[] bytes = Base64.decode(b64, Base64.NO_WRAP);
                String ym = new java.text.SimpleDateFormat("yyyy/MM", java.util.Locale.US).format(new java.util.Date());
                File dir = new File(getFilesDir(), "attachments/" + ym);
                if (!dir.exists() && !dir.mkdirs()) return "";
                String safe = (ext == null || !ext.matches("[a-zA-Z0-9]{2,5}")) ? "jpg" : ext.toLowerCase();
                String name = java.util.UUID.randomUUID().toString().replace("-", "") + "." + safe;
                File f = new File(dir, name);
                FileOutputStream os = new FileOutputStream(f);
                os.write(bytes);
                os.close();
                return "file:attachments/" + ym + "/" + name;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String readAttachment(String ref) {
            try {
                String rel = ref != null && ref.indexOf("file:") == 0 ? ref.substring(5) : ref;
                File f = new File(getFilesDir(), rel);
                if (!f.exists() || f.length() <= 0 || f.length() > 20 * 1024 * 1024) return "";
                byte[] buf = new byte[(int) f.length()];
                java.io.FileInputStream is = new java.io.FileInputStream(f);
                int off = 0;
                while (off < buf.length) {
                    int n = is.read(buf, off, buf.length - off);
                    if (n <= 0) break;
                    off += n;
                }
                is.close();
                return Base64.encodeToString(buf, Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public int sdkInt() { return Build.VERSION.SDK_INT; }

        @JavascriptInterface
        public int statusBarHeightPx() {
            try {
                int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
                return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
            } catch (Exception e) { return 0; }
        }

        /* GZ-RB-042：每页一份独立 HTML（JS 用 \u0001 连接），逐页加载后直接绘制到
           PdfDocument，不依赖 WebView 滚动与系统打印对话框。
           GZ-RB-043：save=true 落下载目录；share=true 落 cache/share 并打开系统分享。 */
        @JavascriptInterface
        public boolean savePdf(final String pagesHtml, final String fileName, final int pageCount) {
            return startPdf(pagesHtml, fileName, pageCount, false);
        }

        @JavascriptInterface
        public boolean sharePdf(final String pagesHtml, final String fileName, final int pageCount) {
            return startPdf(pagesHtml, fileName, pageCount, true);
        }

        private boolean startPdf(final String pagesHtml, final String fileName, final int pageCount,
                                 final boolean share) {
            final String name = (fileName == null || fileName.isEmpty()) ? "结算单.pdf" : fileName;
            final int pages = Math.max(1, pageCount);
            final String[] docs = (pagesHtml == null ? "" : pagesHtml).split("\u0001", -1);
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        ensurePrintWeb();
                        File tmp = new File(getCacheDir(), "gzpdf-" + System.currentTimeMillis() + ".pdf");
                        renderPage(docs, name, 0, pages, new PdfDocument(), tmp,
                                new Handler(Looper.getMainLooper()), share);
                    } catch (Exception e) {
                        evaluate("GZ.onPdfFail&&GZ.onPdfFail('PDF 服务不可用')");
                    }
                }
            });
            return true;
        }

        private void ensurePrintWeb() {
            DisplayMetrics dm = getResources().getDisplayMetrics();
            int w = Math.round(794f * dm.density);
            int h = Math.round(1123f * dm.density);
            if (printWeb == null) {
                printWeb = new WebView(MainActivity.this);
                printWeb.setBackgroundColor(0xFFFFFFFF);
                WebSettings ps = printWeb.getSettings();
                ps.setJavaScriptEnabled(false);
                ps.setUseWideViewPort(true);
                ps.setLoadWithOverviewMode(false);
                ps.setSupportZoom(false);
                /* 软件层保证 draw(Canvas) 能稳定取到内容（硬件层在离屏视图上可能为空） */
                printWeb.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
                printWeb.setVisibility(View.INVISIBLE);
                ((FrameLayout) findViewById(android.R.id.content)).addView(printWeb,
                        new FrameLayout.LayoutParams(w, h));
            } else {
                printWeb.setLayoutParams(new FrameLayout.LayoutParams(w, h));
            }
        }

        private void renderPage(final String[] docs, final String name, final int pageIndex,
                                final int pages, final PdfDocument doc, final File tmp,
                                final Handler handler, final boolean share) {
            if (pageIndex >= pages) {
                try {
                    FileOutputStream os = new FileOutputStream(tmp);
                    doc.writeTo(os);
                    os.close();
                    doc.close();
                    if (share) {
                        File dir = new File(getCacheDir(), "share");
                        if (!dir.exists()) dir.mkdirs();
                        File target = new File(dir, name.replace("/", "_").replace("\\", "_"));
                        FileInputStream in = new FileInputStream(tmp);
                        FileOutputStream out = new FileOutputStream(target);
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        in.close(); out.close();
                        tmp.delete();
                        if (!shareUri(target, name)) {
                            evaluate("GZ.onPdfFail&&GZ.onPdfFail('没有可用的分享应用')");
                        } else {
                            evaluate("GZ.onPdfShared&&GZ.onPdfShared()");
                        }
                    } else {
                        publishPdf(tmp, name);
                    }
                } catch (Exception e) {
                    try { doc.close(); } catch (Exception ignored) {}
                    tmp.delete();
                    evaluate("GZ.onPdfFail&&GZ.onPdfFail('PDF 写入失败')");
                }
                return;
            }
            final String pageHtml = docs.length > 0 ? docs[Math.min(pageIndex, docs.length - 1)] : "";
            printWeb.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView view, String url) {
                    handler.postDelayed(new Runnable() {
                        @Override public void run() {
                            try {
                                Bitmap bmp = Bitmap.createBitmap(printWeb.getWidth(), printWeb.getHeight(),
                                        Bitmap.Config.ARGB_8888);
                                Canvas c = new Canvas(bmp);
                                printWeb.draw(c);
                                PdfDocument.PageInfo info = new PdfDocument.PageInfo.Builder(595, 842, pageIndex + 1).create();
                                PdfDocument.Page pg = doc.startPage(info);
                                pg.getCanvas().drawBitmap(bmp, null, new Rect(0, 0, 595, 842),
                                        new Paint(Paint.FILTER_BITMAP_FLAG));
                                doc.finishPage(pg);
                                bmp.recycle();
                            } catch (Exception e) {
                                /* 单页绘制失败不阻断后续页 */
                            }
                            renderPage(docs, name, pageIndex + 1, pages, doc, tmp, handler, share);
                        }
                    }, 280);
                }
            });
            printWeb.loadDataWithBaseURL("file:///android_asset/app/", pageHtml, "text/html", "utf-8", null);
        }

        private void publishPdf(File tmp, String name) {
            try {
                byte[] data = new byte[(int) tmp.length()];
                FileInputStream in = new FileInputStream(tmp);
                int off = 0, n;
                while (off < data.length && (n = in.read(data, off, data.length - off)) > 0) off += n;
                in.close();
                String path;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    cv.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                    cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) throw new Exception("无法创建下载文件");
                    java.io.OutputStream os = getContentResolver().openOutputStream(uri);
                    os.write(data);
                    os.close();
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(uri, done, null, null);
                    path = "下载/" + name;
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = getFilesDir();
                    File f = new File(dir, name);
                    FileOutputStream os = new FileOutputStream(f);
                    os.write(data);
                    os.close();
                    path = f.getAbsolutePath();
                }
                tmp.delete();
                toast("PDF 已保存到「下载」：" + name);
                evaluate("GZ.onPdfSaved&&GZ.onPdfSaved('" + path.replace("\\", "\\\\").replace("'", "\\'") + "')");
            } catch (Exception e) {
                tmp.delete();
                evaluate("GZ.onPdfFail&&GZ.onPdfFail('" + String.valueOf(e.getMessage()).replace("'", " ") + "')");
            }
        }

        /* GZ-RB-043：Excel / CSV 等导出文件分享（写 cache/share 后打开系统分享） */
        @JavascriptInterface
        public boolean shareFile(String name, String base64, String mime) {
            try {
                String safe = (name == null || name.isEmpty() ? "导出文件" : name)
                        .replace("/", "_").replace("\\", "_");
                File dir = new File(getCacheDir(), "share");
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, safe);
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                FileOutputStream os = new FileOutputStream(f);
                os.write(bytes);
                os.close();
                return shareUri(f, safe);
            } catch (Exception e) { return false; }
        }

        private boolean shareUri(File f, String name) {
            try {
                if (f == null || !f.exists()) return false;
                Uri uri = Uri.parse("content://" + ShareProvider.AUTHORITY + "/" + Uri.encode(f.getName()));
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mimeOf(f.getName()));
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_SUBJECT, name);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(send, "分享到"));
                return true;
            } catch (Exception e) { return false; }
        }

        private String mimeOf(String name) {
            String n = name == null ? "" : name.toLowerCase();
            if (n.endsWith(".pdf")) return "application/pdf";
            if (n.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            if (n.endsWith(".csv")) return "text/csv";
            if (n.endsWith(".gzj") || n.endsWith(".gzjx") || n.endsWith(".json")) return "application/json";
            return "application/octet-stream";
        }

        /* GZ-RB-045：今日待办通知配置 / 上报 / 权限 */
        @JavascriptInterface
        public String todoNotifyState() {
            try {
                JSONObject o = new JSONObject();
                o.put("enabled", TodoNotify.enabled(MainActivity.this));
                o.put("minutes", TodoNotify.remindMinutes(MainActivity.this));
                o.put("quietStart", TodoNotify.quietStart(MainActivity.this));
                o.put("quietEnd", TodoNotify.quietEnd(MainActivity.this));
                o.put("permission", TodoNotify.hasPermission(MainActivity.this));
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public boolean todoNotifyConfigure(String json) {
            try {
                JSONObject o = new JSONObject(json == null ? "{}" : json);
                boolean en = o.optBoolean("enabled", false);
                int minutes = o.optInt("minutes", 8 * 60);
                int qs = o.optInt("quietStart", 22 * 60);
                int qe = o.optInt("quietEnd", 7 * 60);
                TodoNotify.saveConfig(MainActivity.this, en, minutes, qs, qe);
                if (en) {
                    TodoNotify.ensureChannel(MainActivity.this);
                    if (Build.VERSION.SDK_INT >= 33 && !TodoNotify.hasPermission(MainActivity.this)) {
                        final MainActivity act = MainActivity.this;
                        runOnUiThread(new Runnable() {
                            @Override public void run() {
                                act.requestPermissions(
                                        new String[] { "android.permission.POST_NOTIFICATIONS" },
                                        REQ_NOTIFY_PERM);
                            }
                        });
                    }
                }
                return en;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean todoNotifyPush(String json) {
            try {
                TodoNotify.savePayload(MainActivity.this, json == null ? "" : json);
                int count = 0;
                try { count = new JSONObject(json == null ? "{}" : json).optInt("count", 0); } catch (Exception ignored) {}
                if (count <= 0) { TodoNotify.cancelNotification(MainActivity.this); return true; }
                if (TodoNotify.enabled(MainActivity.this)) {
                    TodoNotify.maybeShow(MainActivity.this, false);
                }
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean todoNotifyRequestPermission() {
            final MainActivity act = MainActivity.this;
            if (Build.VERSION.SDK_INT >= 33 && !TodoNotify.hasPermission(act)) {
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        act.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, REQ_NOTIFY_PERM);
                    }
                });
                return false;
            }
            TodoNotify.ensureChannel(act);
            return true;
        }

        /* GZ-RB-052：事项到点提醒（每条记事独立 Alarm；数据仍在 WebView 账本） */
        @JavascriptInterface
        public boolean memoAlarmSet(String json) {
            try {
                JSONObject o = new JSONObject(json == null ? "{}" : json);
                String id = o.optString("id", "");
                long at = o.optLong("at", 0);
                String text = o.optString("text", "");
                String project = o.optString("project", "");
                /* 先把渠道建出来：通知设置里才有「事项提醒」这一栏可调 */
                MemoNotify.ensureChannel(MainActivity.this);
                return MemoAlarms.set(MainActivity.this, id, at, text, project);
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void memoAlarmCancel(String id) {
            MemoAlarms.cancel(MainActivity.this, id);
        }

        @JavascriptInterface
        public void memoAlarmSync() {
            try { MemoAlarms.syncAll(MainActivity.this); } catch (Exception ignored) {}
        }

        /* GZ-RB-052：Android 14+ 默认不授予精确闹钟，未授权时提醒会被系统延迟。
           JS 侧据此显示「精确到点提醒」状态并引导去系统设置开启。 */
        @JavascriptInterface
        public boolean memoExactAlarmOk() {
            if (Build.VERSION.SDK_INT < 31) return true;
            try {
                AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
                return am != null && am.canScheduleExactAlarms();
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void memoExactAlarmSettings() {
            if (Build.VERSION.SDK_INT < 31) return;
            /* JS 桥在 WebView 的 JavaBridge 线程回调，跳系统页必须回主线程，否则部分 ROM 静默丢弃 */
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    } catch (Exception e) {
                        try {
                            Intent i2 = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.parse("package:" + getPackageName()));
                            startActivity(i2);
                        } catch (Exception ignored) {}
                    }
                }
            });
        }

        /* 提醒守护：前台常驻静音通知，系统更不容易把到点闹钟清掉 */
        @JavascriptInterface
        public boolean memoGuardGet() {
            try { return MemoGuardService.enabled(MainActivity.this); } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean memoGuardSet(boolean on) {
            try { MemoGuardService.setEnabled(MainActivity.this, on); return on; } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void memoGuardRefresh() {
            try { MemoGuardService.refresh(MainActivity.this); } catch (Exception ignored) {}
        }

        /* 事项提醒的「能不能响」自查：权限被拒 / 用户关了本应用通知时，
           JS 侧据此在记事页直接提示，而不是让提醒静默丢掉。 */
        @JavascriptInterface
        public boolean memoNotifyOk() {
            try { return MemoNotify.canNotify(MainActivity.this); } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean memoNotifyTest() {
            try { return MemoNotify.showTest(MainActivity.this); } catch (Exception e) { return false; }
        }

        /* 通知被关掉时直接跳到本应用的通知设置页（各 ROM 的深层页面不一，失败退到应用详情） */
        @JavascriptInterface
        public void openNotifySettings() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        /* 优先落到「事项提醒」渠道页：整应用通知开着、只有渠道被静音的情况也能修 */
                        if (Build.VERSION.SDK_INT >= 26) {
                            Intent ch = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                            ch.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                            ch.putExtra(Settings.EXTRA_CHANNEL_ID, MemoNotify.CHANNEL);
                            startActivity(ch);
                            return;
                        }
                        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                        startActivity(i);
                    } catch (Exception e) {
                        try {
                            Intent i2 = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.parse("package:" + getPackageName()));
                            startActivity(i2);
                        } catch (Exception ignored) {}
                    }
                }
            });
        }

        /* P1-16：提醒白名单步骤页的「打开系统设置」。各 ROM 没有统一的白名单页，
           这里只保证进到本应用的系统详情页；进不去再退到系统设置首页。 */
        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    } catch (Exception e) {
                        try {
                            startActivity(new Intent(Settings.ACTION_SETTINGS));
                        } catch (Exception ignored) {}
                    }
                }
            });
        }

        /* P1-16：WebView 的 UA 在国产 ROM 上不一定带品牌（小米 UA 常无 MIUI），
           白名单页优先用厂商 / 型号判断默认机型。 */
        @JavascriptInterface
        public String deviceBrand() {
            try {
                return (Build.MANUFACTURER + " " + Build.BRAND + " " + Build.MODEL).toLowerCase();
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String appVersion() {
            try {
                android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pi.versionName == null ? "0.0.0" : pi.versionName;
            } catch (android.content.pm.PackageManager.NameNotFoundException e) {
                return "0.0.0";
            }
        }

        /* 备份加密：AES-256-GCM，PBKDF2-SHA256 210000 次派生；salt 16B / iv 12B */
        private byte[] deriveKey(String pwd, byte[] salt) throws Exception {
            javax.crypto.spec.PBEKeySpec spec = new javax.crypto.spec.PBEKeySpec(pwd.toCharArray(), salt, 210000, 256);
            byte[] key = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            spec.clearPassword();
            return key;
        }

        @JavascriptInterface
        public String cryptoSeal(String plain, String pwd) {
            try {
                byte[] salt = new byte[16], iv = new byte[12];
                new java.security.SecureRandom().nextBytes(salt);
                new java.security.SecureRandom().nextBytes(iv);
                javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
                c.init(javax.crypto.Cipher.ENCRYPT_MODE,
                    new javax.crypto.spec.SecretKeySpec(deriveKey(pwd, salt), "AES"),
                    new javax.crypto.spec.GCMParameterSpec(128, iv));
                byte[] ct = c.doFinal(plain.getBytes("UTF-8"));
                byte[] out = new byte[salt.length + iv.length + ct.length];
                System.arraycopy(salt, 0, out, 0, salt.length);
                System.arraycopy(iv, 0, out, salt.length, iv.length);
                System.arraycopy(ct, 0, out, salt.length + iv.length, ct.length);
                return "gzjx2:" + Base64.encodeToString(out, Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public String cryptoOpen(String token, String pwd) {
            try {
                String b64 = token != null && token.indexOf("gzjx2:") == 0 ? token.substring(6) : token;
                byte[] all = Base64.decode(b64, Base64.NO_WRAP);
                if (all.length < 29) return "";
                byte[] salt = new byte[16], iv = new byte[12];
                System.arraycopy(all, 0, salt, 0, 16);
                System.arraycopy(all, 16, iv, 0, 12);
                javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
                c.init(javax.crypto.Cipher.DECRYPT_MODE,
                    new javax.crypto.spec.SecretKeySpec(deriveKey(pwd, salt), "AES"),
                    new javax.crypto.spec.GCMParameterSpec(128, iv));
                return new String(c.doFinal(all, 28, all.length - 28), "UTF-8");
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() { @Override public void run() { finish(); } });
        }
    }

    private void evaluate(final String js) {
        runOnUiThread(new Runnable() {
            @Override public void run() { if (web != null) web.evaluateJavascript(js, null); }
        });
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override public void run() { Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show(); }
        });
    }
}


