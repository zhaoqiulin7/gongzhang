package com.gongzhang.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/* GZ-RB-045：每日定时提醒（应用未运行也能送达） */
public class TodoAlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        TodoNotify.maybeShow(context, true);
        if (TodoNotify.enabled(context)) TodoNotify.schedule(context);   /* 单次闹钟：重排下一天 */
    }
}
