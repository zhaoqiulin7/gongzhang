package com.gongzhang.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

/* GZ-RB-052：事项提醒通知。
   独立渠道「事项提醒」；点击打开 #/memo/<id>；通知内容只含记事文字与项目简称，不含金额。
   铃声用自带的 gz_chime.wav（两声钟声），走 USAGE_ALARM 通道：比默认通知音更清脆、
   音量跟闹钟走，静音模式下也能听见。渠道 id 带 v2 后缀，老安装才能换到新铃声。 */
public final class MemoNotify {
    static final String CHANNEL = "gz_memo_v2";
    static final String CHANNEL_OLD = "gz_memo";
    static final String GUARD_CHANNEL = "gz_guard";
    private static final int BASE_NOTIFY = 6200;
    private static boolean oldChannelCleaned = false;

    private MemoNotify() {}

    private static int notifyId(String id) {
        return BASE_NOTIFY + (Math.abs(String.valueOf(id).hashCode()) % 100000);
    }

    /** 自带铃声的 Uri；取不到资源时退回系统通知音。 */
    static Uri chimeUri(Context c) {
        try {
            int id = c.getResources().getIdentifier("gz_chime", "raw", c.getPackageName());
            if (id != 0) {
                return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + c.getPackageName() + "/" + id);
            }
        } catch (Exception ignored) {}
        return android.provider.Settings.System.DEFAULT_NOTIFICATION_URI;
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "事项提醒", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("现场记事的到点提醒，自带钟声，音量跟闹钟走");
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[] { 0, 220, 120, 260 });
        try {
            ch.setSound(chimeUri(c), new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
        } catch (Exception ignored) {}
        ch.setShowBadge(true);
        /* 渠道一旦创建，声音/重要级别由系统记住；这里只在首次创建时生效，不覆盖用户后来的调整 */
        nm.createNotificationChannel(ch);
        if (!oldChannelCleaned) {
            oldChannelCleaned = true;
            /* 旧渠道用的是系统默认铃声，删掉避免设置里出现两个「事项提醒」 */
            try { nm.deleteNotificationChannel(CHANNEL_OLD); } catch (Exception ignored) {}
        }
    }

    /** 渠道被用户单独静音（重要级别=无）时，通知进不来也听不见。 */
    static boolean channelSilent(Context c) {
        if (Build.VERSION.SDK_INT < 26) return false;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            NotificationChannel ch = nm.getNotificationChannel(CHANNEL);
            return ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE;
        } catch (Exception e) {
            return false;
        }
    }

    /** 通知能不能真正弹出来：Android 13+ 要 POST_NOTIFICATIONS，另外还要用户没关本应用 / 本渠道。 */
    static boolean canNotify(Context c) {
        if (!TodoNotify.hasPermission(c)) return false;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            return nm.areNotificationsEnabled() && !channelSilent(c);
        } catch (Exception e) {
            return true;
        }
    }

    /** 发一条测试提醒：让用户自己确认「通知 + 声音」在当前机型上是否真的会响。 */
    static boolean showTest(Context c) {
        if (!canNotify(c)) return false;
        String id = "memo-test-" + System.currentTimeMillis();
        show(c, id, "这是一条测试提醒：如果看到通知并听到提示音，说明到点提醒可用", "");
        return true;
    }

    static void show(Context c, String id, String text, String project) {
        if (!canNotify(c)) {
            android.util.Log.w("GZMemo", "notify skipped: no POST_NOTIFICATIONS / notifications disabled");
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
                /* 按「闹钟类」发：免打扰的「仅闹钟」模式也会放行，国产 ROM 的智能降噪也不容易静音 */
                .setCategory(Notification.CATEGORY_ALARM)
                .setWhen(System.currentTimeMillis());
        if (Build.VERSION.SDK_INT < 26) {
            /* 8.0 以下没有渠道，声音/震动必须写在通知上：同样用自带钟声 + 闹钟通道 */
            b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_VIBRATE);
            try {
                b.setSound(chimeUri(c), new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
            } catch (Exception ignored) {}
        }
        if (project != null && project.length() > 0) b.setSubText(project);
        try {
            nm.notify(notifyId(id), b.build());
            android.util.Log.i("GZMemo", "notify ok id=" + id + " text=" + body);
        } catch (Exception e) {
            android.util.Log.w("GZMemo", "notify failed: " + e);
        }
    }
}
