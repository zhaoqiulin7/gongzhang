package com.gongzhang.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import org.json.JSONObject;

/* GZ-RB-052：事项到点广播。重新读库校验，避免已完成/已改时间的旧闹钟误报。 */
public class MemoAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "GZMemo";

    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra(MemoAlarms.EXTRA_ID);
        if (id == null || id.length() == 0) return;
        JSONObject m = MemoAlarms.read(context, id);
        if (m == null) {
            /* 读不到账本（WAL 未 checkpoint / 库被占用）时按排程时携带的文本兜底，
               避免系统升级后读库行为差异导致提醒直接丢失。 */
            String fallback = intent.getStringExtra(MemoAlarms.EXTRA_TEXT);
            Log.w(TAG, "memo unreadable, fallback id=" + id + " hasText=" + (fallback != null && fallback.length() > 0));
            if (fallback != null && fallback.length() > 0) {
                MemoNotify.show(context, id, fallback, intent.getStringExtra(MemoAlarms.EXTRA_PROJECT));
            }
            return;
        }
        if ("DONE".equals(m.optString("status", "OPEN"))) return;
        long at = m.optLong("remind_ms", 0);
        if (at <= 0) return;
        /* 允许 5 分钟的系统延迟；超过说明是改过时间的旧闹钟，不再打扰 */
        if (at > System.currentTimeMillis() + 5 * 60 * 1000L) return;
        String project = intent.getStringExtra(MemoAlarms.EXTRA_PROJECT);
        if (project == null || project.length() == 0) project = m.optString("project", "");
        MemoNotify.show(context, id, m.optString("text", "有一条事项需要处理"), project);
    }
}
