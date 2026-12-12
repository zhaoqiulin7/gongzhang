package com.gongzhang.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/* GZ-RB-052：事项提醒通知。
   独立渠道「事项提醒」；点击打开 #/memo/<id>；通知内容只含记事文字与项目简称，不含金额。 */
public final class MemoNotify {
    static final String CHANNEL = "gz_memo";
    private static final int BASE_NOTIFY = 6200;

    private MemoNotify() {}

    private static int notifyId(String id) {
        return BASE_NOTIFY + (Math.abs(String.valueOf(id).hashCode()) % 100000);
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "事项提醒", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("现场记事的到点提醒");
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }

    static void show(Context c, String id, String text, String project) {
        if (!TodoNotify.hasPermission(c)) {
            android.util.Log.w("GZMemo", "notify skipped: no POST_NOTIFICATIONS");
            return;
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("gz_route", "#/memo/" + id);
        PendingIntent pi = PendingIntent.getActivity(c, notifyId(id), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        String body = text == null || text.length() == 0 ? "有一条事项需要处理" : text;
        b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("工账 · 事项提醒")
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setWhen(System.currentTimeMillis());
        if (project != null && project.length() > 0) b.setSubText(project);
        try {
            nm.notify(notifyId(id), b.build());
            android.util.Log.i("GZMemo", "notify ok id=" + id + " text=" + body);
        } catch (Exception e) {
            android.util.Log.w("GZMemo", "notify failed: " + e);
        }
    }
}
