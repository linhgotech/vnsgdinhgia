export interface OfflineSurveyPhoto {
  id: string;
  angleCode: string;
  customName: string;
  dataUrl: string;
  sha256: string;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters?: number;
  street?: string;
  ward?: string;
  district?: string;
  province?: string;
  addressText?: string;
  headingDeg?: number | null;
  headingLabel?: string;
  capturedAtIso: string;
  watermarkApplied: boolean;
}

export interface OfflineSurveyDraft {
  idempotencyKey: string;
  caseId: string;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters: number;
  addressText?: string;
  inspectedAtIso: string;
  guideFullName: string;
  guideSignatureDataUrl: string;
  photos: OfflineSurveyPhoto[];
  fieldNotes: string;
  syncStatus: 'PENDING_SYNC' | 'SYNCED' | 'FAILED';
  updatedAtIso: string;
}

const DB_NAME = 'vnsg_offline_field_db';
const DB_VERSION = 1;
const STORE_NAME = 'vnsg_survey_queue';

function openSurveyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB không khả dụng trên môi trường này.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function sha256HexBrowser(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveOfflineSurveyDraft(draft: OfflineSurveyDraft): Promise<void> {
  const db = await openSurveyDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listOfflineSurveyDrafts(caseId?: string): Promise<OfflineSurveyDraft[]> {
  const db = await openSurveyDb();
  const rows = await new Promise<OfflineSurveyDraft[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as OfflineSurveyDraft[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return caseId ? rows.filter((r) => r.caseId === caseId) : rows;
}

export async function markSurveyDraftStatus(
  idempotencyKey: string,
  syncStatus: OfflineSurveyDraft['syncStatus'],
): Promise<void> {
  const db = await openSurveyDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(idempotencyKey);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineSurveyDraft | undefined;
      if (existing) {
        store.put({ ...existing, syncStatus, updatedAtIso: new Date().toISOString() });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
