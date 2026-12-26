export interface VibeHistorySnapshot {
  id: string;
  scopeKey: string;
  code: string;
  prevCode?: string;
  summary: string;
  changedBlocks: string[];
  instruction: string;
  createdAt: number;
}

const DB_NAME = 'mathmotion_vibe_history';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';
const MAX_SNAPSHOTS_PER_SCOPE = 20;

const memoryFallback = new Map<string, VibeHistorySnapshot[]>();

function openVibeDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('scopeKey', 'scopeKey', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadVibeHistory(scopeKey: string): Promise<VibeHistorySnapshot[]> {
  const normalizedScope = (scopeKey || 'default').trim() || 'default';
  const db = await openVibeDb();
  if (!db) {
    return [...(memoryFallback.get(normalizedScope) || [])].sort((a, b) => a.createdAt - b.createdAt);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('scopeKey');
      const req = index.getAll(normalizedScope);
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as VibeHistorySnapshot[]) : [];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows.slice(-MAX_SNAPSHOTS_PER_SCOPE));
      };
      req.onerror = () => {
        resolve([...(memoryFallback.get(normalizedScope) || [])]);
      };
    } catch {
      resolve([...(memoryFallback.get(normalizedScope) || [])]);
    }
  });
}

export async function pushVibeSnapshot(
  input: Omit<VibeHistorySnapshot, 'id' | 'createdAt'>
): Promise<VibeHistorySnapshot[]> {
  const scopeKey = (input.scopeKey || 'default').trim() || 'default';
  const entry: VibeHistorySnapshot = {
    ...input,
    scopeKey,
    id: `${scopeKey}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };

  const memList = [...(memoryFallback.get(scopeKey) || []), entry].slice(-MAX_SNAPSHOTS_PER_SCOPE);
  memoryFallback.set(scopeKey, memList);

  const db = await openVibeDb();
  if (!db) {
    return memList;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      const index = store.index('scopeKey');
      const allReq = index.getAll(scopeKey);
      allReq.onsuccess = () => {
        const rows = Array.isArray(allReq.result) ? (allReq.result as VibeHistorySnapshot[]) : [];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        if (rows.length > MAX_SNAPSHOTS_PER_SCOPE) {
          const toDelete = rows.slice(0, rows.length - MAX_SNAPSHOTS_PER_SCOPE);
          for (const old of toDelete) {
            store.delete(old.id);
          }
        }
        resolve(rows.slice(-MAX_SNAPSHOTS_PER_SCOPE));
      };
      allReq.onerror = () => resolve(memList);
    } catch {
      resolve(memList);
    }
  });
}

export async function clearVibeHistory(scopeKey: string): Promise<void> {
  const normalizedScope = (scopeKey || 'default').trim() || 'default';
  memoryFallback.delete(normalizedScope);
  const db = await openVibeDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('scopeKey');
      const req = index.getAllKeys(normalizedScope);
      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result : [];
        for (const k of keys) {
          store.delete(k);
        }
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface DiffLineItem {
  type: 'context' | 'removed' | 'added';
  lineNoBefore?: number;
  lineNoAfter?: number;
  text: string;
}

/**
 * Computes a compact contextual line diff between two Python files.
 */
export function computeSimpleLineDiff(beforeCode: string, afterCode: string, maxLines = 180): DiffLineItem[] {
  const a = String(beforeCode || '').replace(/\r\n/g, '\n').split('\n');
  const b = String(afterCode || '').replace(/\r\n/g, '\n').split('\n');
  if (a.join('\n') === b.join('\n')) return [];

  // Prefix & suffix trim so large files stay instant O(diffLines^2)
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++;
  }
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }

  const out: DiffLineItem[] = [];
  const ctxBefore = Math.max(0, start - 2);
  for (let i = ctxBefore; i < start; i++) {
    out.push({ type: 'context', lineNoBefore: i + 1, lineNoAfter: i + 1, text: a[i] });
  }

  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);

  if (midA.length <= 240 && midB.length <= 240) {
    // Myers/DP LCS on changed slice
    const n = midA.length;
    const m = midB.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && midA[i] === midB[j]) {
        out.push({
          type: 'context',
          lineNoBefore: start + i + 1,
          lineNoAfter: start + j + 1,
          text: midA[i],
        });
        i++;
        j++;
      } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
        out.push({
          type: 'added',
          lineNoAfter: start + j + 1,
          text: midB[j],
        });
        j++;
      } else if (i < n) {
        out.push({
          type: 'removed',
          lineNoBefore: start + i + 1,
          text: midA[i],
        });
        i++;
      }
      if (out.length >= maxLines) break;
    }
  } else {
    for (let i = 0; i < midA.length && out.length < maxLines; i++) {
      out.push({ type: 'removed', lineNoBefore: start + i + 1, text: midA[i] });
    }
    for (let j = 0; j < midB.length && out.length < maxLines; j++) {
      out.push({ type: 'added', lineNoAfter: start + j + 1, text: midB[j] });
    }
  }

  const tailCount = Math.min(2, a.length - 1 - endA);
  for (let k = 1; k <= tailCount && out.length < maxLines; k++) {
    out.push({
      type: 'context',
      lineNoBefore: endA + k + 1,
      lineNoAfter: endB + k + 1,
      text: a[endA + k],
    });
  }

  return out;
}
