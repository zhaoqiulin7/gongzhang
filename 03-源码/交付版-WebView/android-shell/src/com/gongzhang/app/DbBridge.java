package com.gongzhang.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;

/** 工账 · SQLite 持久化桥。
 *  逐实体存储 gz_entity(kind, id, payload)，写操作在单事务内完成；
 *  payload 保留完整 JSON，与现有 JS 口径引擎字段一一对应，避免有损映射。
 *  WAL + synchronous=FULL 保证掉电/强杀后已提交数据不丢。 */
public class DbBridge {
    private static final String TABLE = "gz_entity";
    private static final String SINGLETON = "__singleton__";
    private final Helper helper;

    public DbBridge(Context context) {
        helper = new Helper(context);
        SQLiteDatabase db = helper.getWritableDatabase();
        try {
            Cursor c = db.rawQuery("PRAGMA journal_mode=WAL", null);
            if (c != null) { c.moveToFirst(); c.close(); }
            db.execSQL("PRAGMA synchronous=FULL");
        } catch (Exception ignored) { }
    }

    private static class Helper extends SQLiteOpenHelper {
        Helper(Context c) { super(c, "gongzhang.db", null, 1); }

        @Override public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE IF NOT EXISTS gz_entity (" +
                    "kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, " +
                    "updated_at TEXT NOT NULL, PRIMARY KEY(kind, id))");
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_gz_entity_kind ON gz_entity(kind)");
        }

        @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
            // v1 尚无历史版本；后续在此补迁移链
        }
    }

    private static String stamp() {
        return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date());
    }

    private static String err(Exception e) {
        String m = e.getMessage();
        if (m == null) m = e.getClass().getSimpleName();
        return "{\"ok\":false,\"error\":" + JSONObject.quote(m) + "}";
    }

    /** 全量读取，返回 kind -> 实体数组 的 JSON。空库返回 {}。
     *  拼接规则：{"k1":[p1,p2],"k2":[p3]}。
     *  注意：切换 kind 时只补 ']' 关闭上一个数组，'}' 只能在最后收尾一次；
     *  早前版本在切换 kind 时误补 ']}'，导致 JSON 提前闭合、整库解析失败，
     *  WebView 侧只能回退 localStorage 旧副本（真机上表现为数据回退/丢失）。
     *  单条 payload 非法时跳过该条并记日志，避免一条脏数据拖垮整库。 */
    @JavascriptInterface
    public String dbLoad() {
        StringBuilder sb = new StringBuilder("{");
        SQLiteDatabase db = helper.getReadableDatabase();
        Cursor c = db.rawQuery("SELECT kind,payload FROM " + TABLE + " ORDER BY kind, rowid", null);
        try {
            String current = null;
            boolean firstKind = true, firstItem = true;
            int skipped = 0;
            while (c.moveToNext()) {
                String kind = c.getString(0), payload = c.getString(1);
                if (!kind.equals(current)) {
                    if (!firstKind) sb.append("]");
                    if (!firstKind) sb.append(",");
                    sb.append("\"").append(escape(kind)).append("\":[");
                    current = kind; firstKind = false; firstItem = true;
                }
                if (payload == null || payload.trim().isEmpty()) { skipped++; continue; }
                try {
                    new JSONObject(payload);   /* 合法性校验：非法 JSON 不进结果 */
                } catch (Exception pe) {
                    skipped++;
                    Log.w("GongzhangDb", "跳过非法 payload kind=" + kind + " : " + pe.getMessage());
                    continue;
                }
                if (!firstItem) sb.append(",");
                sb.append(payload);
                firstItem = false;
            }
            if (!firstKind) sb.append("]");
            sb.append("}");
            if (skipped > 0) Log.w("GongzhangDb", "dbLoad 跳过非法实体 " + skipped + " 条");
            return sb.toString();
        } finally { c.close(); }
    }

    /** JSON 字符串转义（kind 名理论上都是标识符，这里做防御） */
    private static String escape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    /** 应用逐实体变更，全部在一个事务内：{kind:{upsert:[...],delete:[id,...]}}。 */
    @JavascriptInterface
    public String dbApply(String changes) {
        try {
            JSONObject root = new JSONObject(changes);
            SQLiteDatabase db = helper.getWritableDatabase();
            db.beginTransaction();
            try {
                Iterator<String> kinds = root.keys();
                while (kinds.hasNext()) {
                    String kind = kinds.next();
                    JSONObject ch = root.getJSONObject(kind);
                    JSONArray del = ch.optJSONArray("delete");
                    if (del != null) {
                        for (int i = 0; i < del.length(); i++) {
                            db.delete(TABLE, "kind=? AND id=?", new String[]{kind, del.getString(i)});
                        }
                    }
                    JSONArray up = ch.optJSONArray("upsert");
                    if (up != null) {
                        for (int i = 0; i < up.length(); i++) {
                            JSONObject o = up.getJSONObject(i);
                            ContentValues v = new ContentValues();
                            v.put("kind", kind);
                            v.put("id", o.optString("id", SINGLETON));
                            v.put("payload", o.toString());
                            v.put("updated_at", stamp());
                            db.insertWithOnConflict(TABLE, null, v, SQLiteDatabase.CONFLICT_REPLACE);
                        }
                    }
                }
                db.setTransactionSuccessful();
                return "{\"ok\":true}";
            } finally { db.endTransaction(); }
        } catch (Exception e) { return err(e); }
    }

    /** 首次启动把旧 localStorage 整库 JSON 导入 SQLite，单事务完成。 */
    @JavascriptInterface
    public String dbMigrate(String json) {
        try {
            JSONObject root = new JSONObject(json);
            SQLiteDatabase db = helper.getWritableDatabase();
            db.beginTransaction();
            try {
                db.delete(TABLE, null, null);
                Iterator<String> kinds = root.keys();
                while (kinds.hasNext()) {
                    String kind = kinds.next();
                    Object val = root.get(kind);
                    JSONArray arr = (val instanceof JSONArray) ? (JSONArray) val : new JSONArray().put(val);
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject o = arr.getJSONObject(i);
                        ContentValues v = new ContentValues();
                        v.put("kind", kind);
                        v.put("id", o.optString("id", SINGLETON));
                        v.put("payload", o.toString());
                        v.put("updated_at", stamp());
                        db.insertWithOnConflict(TABLE, null, v, SQLiteDatabase.CONFLICT_REPLACE);
                    }
                }
                db.setTransactionSuccessful();
                return "{\"ok\":true}";
            } finally { db.endTransaction(); }
        } catch (Exception e) { return err(e); }
    }

    @JavascriptInterface
    public String dbStats() {
        JSONObject o = new JSONObject();
        try {
            SQLiteDatabase db = helper.getReadableDatabase();
            Cursor c = db.rawQuery("SELECT kind,COUNT(*) FROM " + TABLE + " GROUP BY kind", null);
            try { while (c.moveToNext()) o.put(c.getString(0), c.getInt(1)); } finally { c.close(); }
        } catch (Exception ignored) { }
        return o.toString();
    }

    @JavascriptInterface
    public String dbIntegrity() {
        try {
            SQLiteDatabase db = helper.getReadableDatabase();
            Cursor c = db.rawQuery("PRAGMA integrity_check", null);
            try { return c.moveToFirst() ? c.getString(0) : "unknown"; } finally { c.close(); }
        } catch (Exception e) { return "error: " + e.getMessage(); }
    }
}
