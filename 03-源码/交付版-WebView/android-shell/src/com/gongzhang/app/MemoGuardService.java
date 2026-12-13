package com.gongzhang.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.IBinder;

import java.util.Calendar;

/* 提醒守护（前台服务）：
   常驻一条静音通知，把进程留在前台级别，减少 MIUI / EMUI 等 ROM 在息屏或清理后台时
   把到点闹钟一起带走。通知只显示「下一条提醒」，不响铃、不占重要级别。
   开关存在 SharedPreferences（默认开），JS 侧可读写。 */
public class MemoGuardService extends Service {
    private static final String CHANNEL = MemoNotify.GUARD_CHANNEL;
    private static final int NID = 6301;
    static final String PREFS = "gz_memo_guard";
    static final String KEY_ON = "on";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean(KEY_ON, true);
    }

    static void setEnabled(Context c, boolean on) {
        prefs(c).edit().putBoolean(KEY_ON, on).apply();
        sync(c);
    }

    /** 有未完成且将来才到点的提醒、且开关打开时才常驻；否则退出，省电也少一条通知。 */
    static void sync(Context c) {
        try {
            long at = MemoAlarms.nextAt(c);
            if (enabled(c) && at > 0) start(c);
            else stop(c);
        } catch (Exception ignored) {}
    }

    /** 提醒内容变了（新增 / 完成 / 改时间），刷新常驻通知上的「下一条」。 */
    static void refresh(Context c) {
        if (!enabled(c)) return;
        try {
            if (MemoAlarms.nextAt(c) > 0) start(c);
            else stop(c);
        } catch (Exception ignored) {}
    }

    static void start(Context c) {
        try {
            Intent i = new Intent(c, MemoGuardService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {
            /* 后台启动前台服务在 Android 12+ 可能被拒；闹钟仍然照常，只是少了保活 */
        }
    }

    static void stop(Context c) {
        try { c.stopService(new Intent(c, MemoGuardService.class)); } catch (Exception ignored) {}
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "提醒守护", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("常驻一条静音通知，让到点提醒不被系统清理");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private static String hm(long at) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        int h = c.get(Calendar.HOUR_OF_DAY), m = c.get(Calendar.MINUTE);
        return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
    }

    private static Notification build(Context c) {
        long at = 0;
        try { at = MemoAlarms.nextAt(c); } catch (Exception ignored) {}
        String sub = at > 0 ? ("下一条 " + hm(at) + "，到点会响铃") : "暂无待提醒";
        Intent open = new Intent(c, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("gz_route", "#/memo");
        PendingIntent pi = PendingIntent.getActivity(c, NID, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        return b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("工账 · 提醒守护中")
                .setContentText(sub)
                .setContentIntent(pi)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setPriority(Notification.PRIORITY_LOW)
                .build();
    }

    @Override public void onCreate() {
        super.onCreate();
        ensureChannel(this);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        try { startForeground(NID, build(this)); } catch (Exception ignored) { return START_NOT_STICKY; }
        /* 顺便把闹钟与账本对齐：ROM 清掉过的提醒在这里补回来 */
        try { MemoAlarms.syncAll(this); } catch (Exception ignored) {}
        return START_STICKY;
    }

    @Override public void onDestroy() {
        try { stopForeground(true); } catch (Exception ignored) {}
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
