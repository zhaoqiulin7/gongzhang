package com.gongzhang.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

import java.util.Calendar;

/* GZ-RB-045：今日待办通知。
   - 触发：应用启动时上报一次（每天/数量变化才提醒）+ 每天固定时间 Alarm 提醒；
   - 免打扰：静默时段内不弹通知；
   - 去重：同一天 + 同一待办数量只提醒一次，数量变化只静默更新；
   - 后台/未运行：AlarmManager + 广播接收器，不依赖 WebView 存活。 */
public final class TodoNotify {
    static final String CHANNEL = "gz_todo";
    static final String PREFS = "gz_todo_notify";
    static final int REQ_NOTIFY = 1001;

    private TodoNotify() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) { return prefs(c).getBoolean("enabled", false); }
    static int remindMinutes(Context c) { return prefs(c).getInt("minutes", 8 * 60); }
    static int quietStart(Context c) { return prefs(c).getInt("quietStart", 22 * 60); }
    static int quietEnd(Context c) { return prefs(c).getInt("quietEnd", 7 * 60); }

    static boolean hasPermission(Context c) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                == PackageManager.PERMISSION_GRANTED;
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "今日待办", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("今日待办与临期提醒");
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }

    static void saveConfig(Context c, boolean enabled, int minutes, int qs, int qe) {
        prefs(c).edit()
                .putBoolean("enabled", enabled)
                .putInt("minutes", minutes)
                .putInt("quietStart", qs)
                .putInt("quietEnd", qe)
                .apply();
        if (enabled) schedule(c);
        else cancel(c);
    }

    static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(c, TodoAlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1001, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Calendar cal = Calendar.getInstance();
        int minutes = remindMinutes(c);
        cal.set(Calendar.HOUR_OF_DAY, minutes / 60);
        cal.set(Calendar.MINUTE, minutes % 60);
        cal.set(Calendar.SECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis()) cal.add(Calendar.DAY_OF_YEAR, 1);
        long at = cal.getTimeInMillis();
        /* 单次闹钟 + 触发后重排下一天：InexactRepeating 的批处理窗口可达数小时，
           提醒会迟到；精确闹钟未授权时退回 allow-while-idle 单次闹钟。 */
        if (Build.VERSION.SDK_INT >= 31 && am.canScheduleExactAlarms()) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(c, TodoAlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1001, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        pi.cancel();
    }

    static void savePayload(Context c, String json) {
        prefs(c).edit().putString("payload", json).apply();
    }

    static boolean inQuietHours(Context c) {
        int now = Calendar.getInstance().get(Calendar.HOUR_OF_DAY) * 60
                + Calendar.getInstance().get(Calendar.MINUTE);
        int qs = quietStart(c), qe = quietEnd(c);
        if (qs == qe) return false;
        return qs < qe ? (now >= qs && now < qe) : (now >= qs || now < qe);
    }

    static void cancelNotification(Context c) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(1001);
            prefs(c).edit().putInt("lastCount", -1).apply();
        } catch (Exception e) {}
    }

    static void maybeShow(Context c, boolean force) {
        if (!enabled(c) || !hasPermission(c) || inQuietHours(c)) return;
        SharedPreferences p = prefs(c);
        String json = p.getString("payload", "");
        if (json == null || json.length() == 0) return;
        int count = 0, updated = 0;
        String title = "今日待办", summary = "有新的待办需要处理";
        try {
            JSONObject o = new JSONObject(json);
            count = o.optInt("count", 0);
            title = o.optString("title", title);
            summary = o.optString("summary", summary);
        } catch (Exception e) { return; }
        if (count <= 0) return;
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
                .format(new java.util.Date());
        String lastDate = p.getString("lastDate", "");
        int lastCount = p.getInt("lastCount", -1);
        boolean same = today.equals(lastDate) && count == lastCount;
        if (same) return;                     /* 每天同量不重复打扰 */

        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("gz_route", "#/recon");
        PendingIntent pi = PendingIntent.getActivity(c, 2001, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        b.setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(title + " " + count + " 项")
                .setContentText(summary)
                .setStyle(new Notification.BigTextStyle().bigText(summary))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setWhen(System.currentTimeMillis());
        nm.notify(1001, b.build());
        p.edit().putString("lastDate", today).putInt("lastCount", count).apply();
    }
}
