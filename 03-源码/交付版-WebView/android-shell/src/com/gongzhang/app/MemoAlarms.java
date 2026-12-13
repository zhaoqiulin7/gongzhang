package com.gongzhang.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;

import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/* GZ-RB-052：事项到点提醒的原生排程。
   与今日待办（固定每日时间）分开：每条记事一个独立 Alarm，按 remind_ms 精确触发；
   数据仍只在 WebView 账本（gz_entity kind='memos'），这里只读并排程，不复制账目。 */
public final class MemoAlarms {
    static final String ACTION = "com.gongzhang.app.MEMO_ALARM";
    static final String EXTRA_ID = "memo_id";
    static final String EXTRA_TEXT = "memo_text";
    static final String EXTRA_PROJECT = "memo_project";
    private static final int REQ_BASE = 6000;

    private MemoAlarms() {}

    private static int requestCode(String id) {
        return REQ_BASE + (Math.abs(String.valueOf(id).hashCode()) % 100000);
    }

    private static PendingIntent pending(Context c, String id, String text, String project, boolean create) {
        Intent i = new Intent(c, MemoAlarmReceiver.class);
        i.setAction(ACTION);
        i.putExtra(EXTRA_ID, id);
        i.putExtra(EXTRA_TEXT, text == null ? "" : text);
        i.putExtra(EXTRA_PROJECT, project == null ? "" : project);
        int flags = create
                ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : (PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        return PendingIntent.getBroadcast(c, requestCode(id), i, flags);
    }

    static boolean set(Context c, String id, long at, String text, String project) {
        if (id == null || id.length() == 0 || at <= System.currentTimeMillis()) return false;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        PendingIntent pi = pending(c, id, text, project, true);
        if (pi == null) return false;
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) {
                /* 到点提醒按“闹钟”排程：系统最高优先级，锁屏可见，且不受后台省电限制，
                   比 setExactAndAllowWhileIdle 更不容易在新系统上被丢弃。 */
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, pi), pi);
            } else {
                /* 精确闹钟未授权：退化为 allow-while-idle 单次闹钟，允许系统小幅延迟 */
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
            android.util.Log.i("GZMemo", "set exact=" + exact + " at=" + at + " id=" + id);
            return true;
        } catch (SecurityException e) {
            try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); return true; }
            catch (Exception ignored) { return false; }
        } catch (Exception e) {
            return false;
        }
    }

    static void cancel(Context c, String id) {
        if (id == null || id.length() == 0) return;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(c, id, "", "", false);
        if (pi != null) { am.cancel(pi); pi.cancel(); }
    }

    /** 从本机账本读一条记事；读不到返回 null。 */
    static JSONObject read(Context c, String id) {
        SQLiteDatabase db = null;
        Cursor cur = null;
        try {
            File f = c.getDatabasePath("gongzhang.db");
            if (!f.exists()) return null;
            db = open(f);
            if (db == null) return null;
            cur = db.rawQuery("SELECT payload FROM gz_entity WHERE kind='memos' AND id=?", new String[]{id});
            if (!cur.moveToFirst()) return null;
            return new JSONObject(cur.getString(0));
        } catch (Exception e) {
            return null;
        } finally {
            if (cur != null) try { cur.close(); } catch (Exception ignored) {}
            if (db != null) try { db.close(); } catch (Exception ignored) {}
        }
    }

    /* GZ-RB-052：库是 WAL 模式，纯只读打开在 Android 14+ 上可能读不到未 checkpoint 的新行，
       先按可写打开让 SQLite 正常回放 WAL，失败再退回只读。 */
    static SQLiteDatabase open(File f) {
        try {
            return SQLiteDatabase.openDatabase(f.getPath(), null, SQLiteDatabase.OPEN_READWRITE);
        } catch (Exception e) {
            try { return SQLiteDatabase.openDatabase(f.getPath(), null, SQLiteDatabase.OPEN_READONLY); }
            catch (Exception ignored) { return null; }
        }
    }

    static List<JSONObject> all(Context c) {
        List<JSONObject> out = new ArrayList<>();
        SQLiteDatabase db = null;
        Cursor cur = null;
        try {
            File f = c.getDatabasePath("gongzhang.db");
            if (!f.exists()) return out;
            db = open(f);
            if (db == null) return out;
            cur = db.rawQuery("SELECT payload FROM gz_entity WHERE kind='memos'", null);
            while (cur.moveToNext()) {
                try { out.add(new JSONObject(cur.getString(0))); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            if (cur != null) try { cur.close(); } catch (Exception ignored) {}
            if (db != null) try { db.close(); } catch (Exception ignored) {}
        }
        return out;
    }

    /** 最早一条「将来且未完成」的提醒时间；没有返回 0。守护服务用它决定要不要常驻。 */
    static long nextAt(Context c) {
        long now = System.currentTimeMillis(), best = 0;
        for (JSONObject m : all(c)) {
            if ("DONE".equals(m.optString("status", "OPEN"))) continue;
            long at = m.optLong("remind_ms", 0);
            if (at <= now) continue;
            if (best == 0 || at < best) best = at;
        }
        return best;
    }

    /** 开机 / 进应用 / 授权后对齐排程：未来且未完成的排上，已完成或已删除的取消。 */
    static void syncAll(Context c) {
        long now = System.currentTimeMillis();
        for (JSONObject m : all(c)) {
            String id = m.optString("id", "");
            if (id.length() == 0) continue;
            boolean done = "DONE".equals(m.optString("status", "OPEN"));
            long at = m.optLong("remind_ms", 0);
            if (done || at <= now) {
                cancel(c, id);
                continue;
            }
            set(c, id, at, m.optString("text", ""), "");
        }
    }
}
