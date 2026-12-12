package com.gongzhang.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/* GZ-RB-045：开机后恢复每日提醒闹钟 */
public class TodoBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (TodoNotify.enabled(context)) TodoNotify.schedule(context);
        /* GZ-RB-052：重启后恢复每条记事的到点提醒 */
        try { MemoAlarms.syncAll(context); } catch (Exception ignored) {}
    }
}
