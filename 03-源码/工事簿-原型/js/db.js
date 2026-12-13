/* 工事簿 · 本地数据层（IndexedDB，离线可用）
   事项与照片/语音分开存：items + blobs；设置类小数据走 localStorage。 */
(function () {
  'use strict';

  const DB_NAME = 'gongshibu';
  const DB_VER = 1;
  let dbPromise = null;
  const urlCache = new Map();

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('当前浏览器不支持离线存储'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('items')) {
          const items = db.createObjectStore('items', { keyPath: 'id' });
          items.createIndex('createdAt', 'createdAt');
          items.createIndex('status', 'status');
          items.createIndex('reminderAt', 'reminderAt');
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('数据库被其他页面占用，请关闭后重试'));
    });
    return dbPromise;
  }

  async function withStore(name, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, mode);
      let result;
      const store = tx.objectStore(name);
      try {
        result = fn(store);
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(result && result.__req ? result.__req.result : result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('事务取消'));
    });
  }

  function request(r) {
    return { __req: r };
  }

  const DB = {
    async allItems() {
      return withStore('items', 'readonly', (s) => request(s.getAll()));
    },
    async getItem(id) {
      return withStore('items', 'readonly', (s) => request(s.get(id)));
    },
    async putItem(item) {
      return withStore('items', 'readwrite', (s) => request(s.put(item)));
    },
    async deleteItem(id) {
      return withStore('items', 'readwrite', (s) => request(s.delete(id)));
    },
    async putBlob(record) {
      return withStore('blobs', 'readwrite', (s) => request(s.put(record)));
    },
    async getBlob(id) {
      const rec = await withStore('blobs', 'readonly', (s) => request(s.get(id)));
      return rec || null;
    },
    async deleteBlob(id) {
      if (urlCache.has(id)) {
        URL.revokeObjectURL(urlCache.get(id));
        urlCache.delete(id);
      }
      return withStore('blobs', 'readwrite', (s) => request(s.delete(id)));
    },
    async clearAll() {
      urlCache.forEach((u) => URL.revokeObjectURL(u));
      urlCache.clear();
      await withStore('items', 'readwrite', (s) => request(s.clear()));
      await withStore('blobs', 'readwrite', (s) => request(s.clear()));
    },
    async blobUrl(id) {
      if (urlCache.has(id)) return urlCache.get(id);
      const rec = await DB.getBlob(id);
      if (!rec || !rec.blob) return null;
      const url = URL.createObjectURL(rec.blob);
      urlCache.set(id, url);
      return url;
    },
    async estimate() {
      try {
        const est = await navigator.storage.estimate();
        return { usage: est.usage || 0, quota: est.quota || 0 };
      } catch (e) {
        return null;
      }
    }
  };

  window.DB = DB;
})();
