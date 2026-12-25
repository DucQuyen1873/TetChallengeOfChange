/**
 * Lớp lưu trữ IndexedDB cho toàn bộ dữ liệu tập luyện, cân nặng, đánh giá tuần và media (ảnh/video).
 * Tự động yêu cầu navigator.storage.persist() để trình duyệt không tự xóa dữ liệu offline.
 */

const DB_NAME = 'TetGym2027DB';
const DB_VERSION = 1;

export const STORES = {
  WORKOUTS: 'workouts',
  WEIGHTS: 'weights',
  ASSESSMENTS: 'assessments',
  MEDIA: 'media',
  SETTINGS: 'settings',
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORES.WORKOUTS)) {
        db.createObjectStore(STORES.WORKOUTS, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORES.WEIGHTS)) {
        db.createObjectStore(STORES.WEIGHTS, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORES.ASSESSMENTS)) {
        db.createObjectStore(STORES.ASSESSMENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.MEDIA)) {
        const mediaStore = db.createObjectStore(STORES.MEDIA, { keyPath: 'id' });
        mediaStore.createIndex('by_date', 'date', { unique: false });
        mediaStore.createIndex('by_exercise', 'exerciseId', { unique: false });
        mediaStore.createIndex('by_kind', 'kind', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
        db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

async function runTx(storeName, mode, operation) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    try {
      const req = operation(store);
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => {
          result = req.result;
        };
      }
    } catch (err) {
      reject(err);
      return;
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

// Generic CRUD
export function getItem(storeName, key) {
  return runTx(storeName, 'readonly', (store) => store.get(key));
}

export function getAllItems(storeName) {
  return runTx(storeName, 'readonly', (store) => store.getAll());
}

export function putItem(storeName, value) {
  return runTx(storeName, 'readwrite', (store) => store.put(value));
}

export function deleteItem(storeName, key) {
  return runTx(storeName, 'readwrite', (store) => store.delete(key));
}

export function clearStore(storeName) {
  return runTx(storeName, 'readwrite', (store) => store.clear());
}

// Settings helpers
export async function getSetting(key, defaultValue = null) {
  const row = await getItem(STORES.SETTINGS, key);
  return row ? row.value : defaultValue;
}

export async function setSetting(key, value) {
  return putItem(STORES.SETTINGS, { key, value, updatedAt: Date.now() });
}

export async function getAllSettings() {
  const rows = await getAllItems(STORES.SETTINGS);
  const out = {};
  for (const r of rows) {
    out[r.key] = r.value;
  }
  return out;
}

// Workouts
export function getWorkout(dateStr) {
  return getItem(STORES.WORKOUTS, dateStr);
}

export function saveWorkout(workoutRecord) {
  return putItem(STORES.WORKOUTS, {
    ...workoutRecord,
    updatedAt: Date.now(),
  });
}

export function deleteWorkout(dateStr) {
  return deleteItem(STORES.WORKOUTS, dateStr);
}

export async function getAllWorkouts() {
  const list = await getAllItems(STORES.WORKOUTS);
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

// Daily Weights
export function saveWeight(dateStr, weightKg, note = '') {
  return putItem(STORES.WEIGHTS, {
    date: dateStr,
    weightKg: Number(weightKg),
    note,
    updatedAt: Date.now(),
  });
}

export function deleteWeight(dateStr) {
  return deleteItem(STORES.WEIGHTS, dateStr);
}

export async function getAllWeights() {
  const list = await getAllItems(STORES.WEIGHTS);
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

// Weekly Assessments
export function saveAssessment(assessment) {
  return putItem(STORES.ASSESSMENTS, {
    ...assessment,
    id: assessment.id || assessment.date,
    updatedAt: Date.now(),
  });
}

export function deleteAssessment(id) {
  return deleteItem(STORES.ASSESSMENTS, id);
}

export async function getAllAssessments() {
  const list = await getAllItems(STORES.ASSESSMENTS);
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

// Media
export function saveMedia(mediaRecord) {
  return putItem(STORES.MEDIA, mediaRecord);
}

export function getMedia(id) {
  return getItem(STORES.MEDIA, id);
}

export function deleteMedia(id) {
  return deleteItem(STORES.MEDIA, id);
}

export async function getAllMedia() {
  const list = await getAllItems(STORES.MEDIA);
  return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * Xóa toàn bộ dữ liệu tất cả store (dùng khi khôi phục sao lưu hoặc đặt lại)
 */
export async function clearAllData() {
  const db = await openDB();
  const names = Object.values(STORES);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    for (const name of names) {
      tx.objectStore(name).clear();
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Yêu cầu trình duyệt giữ bộ nhớ bền vững (Persistent Storage)
 */
export async function requestPersistentStorage() {
  if (!navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    let persisted = false;
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

/**
 * Thống kê dung lượng đã dùng (tổng media trong IndexedDB + ước tính quota trình duyệt)
 */
export async function getStorageStats() {
  const allMedia = await getAllMedia();
  let mediaBytes = 0;
  let imageCount = 0;
  let videoCount = 0;

  for (const item of allMedia) {
    mediaBytes += item.size || (item.blob ? item.blob.size : 0);
    if (item.thumbBlob) mediaBytes += item.thumbBlob.size;
    if (item.mediaType === 'video') videoCount += 1;
    else imageCount += 1;
  }

  let quota = null;
  let usage = null;
  let persisted = false;

  if (navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        quota = est.quota ?? null;
        usage = est.usage ?? null;
      }
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // ignore
    }
  }

  return {
    mediaBytes,
    imageCount,
    videoCount,
    totalMediaCount: allMedia.length,
    usage,
    quota,
    persisted,
  };
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
