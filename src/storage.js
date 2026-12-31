import { DQNAgent } from './dqn.js';

// ------------------------------------------------------------------------------
// Stockage des modèles : IndexedDB (primaire, quota élevé, Float32Array natifs)
// + cache mémoire pour une API synchrone côté application.
// L'ancienne clé localStorage "crossy-rl-models-v1" (JSON texte ~1,8 Mo/modèle,
// limité à ~2 modèles sur un quota de 5 Mo) est migrée puis supprimée au démarrage.
// ------------------------------------------------------------------------------

const LEGACY_LS_KEY = 'crossy-rl-models-v1';
const LS_COMPACT_PREFIX = 'crossy-rl:m:';
const LS_TRASH_PREFIX = 'crossy-rl:t:';
const DB_NAME = 'crossy-rl-db';
const DB_VERSION = 1;

let db = null;
let backend = 'idb'; // 'idb' | 'ls' | 'memory'
let initialized = false;
let initPromise = null;

const activeCache = new Map(); // name -> record (snapshot immuable)
const trashCache = new Map(); // name -> record (avec deletedAt)
const pendingWrites = new Set();
let errorHandler = null;

export function setStorageErrorHandler(fn) {
  errorHandler = fn;
}

function reportStorageError(err) {
  console.error('Erreur de stockage :', err);
  if (errorHandler) {
    try {
      errorHandler(err);
    } catch {
      // ignore
    }
  }
}

// ------------------------------------------------------------------------------
// Conversion compacte des poids (Float32Array binaire ou base64 sans perte)
// ------------------------------------------------------------------------------

function f32ToB64(arr) {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToF32(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

function toF32(value) {
  if (value instanceof Float32Array) return value;
  if (typeof value === 'string') return b64ToF32(value);
  if (ArrayBuffer.isView(value)) return new Float32Array(value.buffer, value.byteOffset, value.length);
  return new Float32Array(value);
}

function packMlp(mlp) {
  return {
    dims: mlp.dims.slice(),
    W: mlp.W.map((w) => w.slice()),
    b: mlp.b.map((b) => b.slice()),
  };
}

export function packAgentData(agent) {
  return {
    version: 1,
    config: { ...agent.config, hidden: Array.isArray(agent.config.hidden) ? agent.config.hidden.slice() : agent.config.hidden },
    steps: agent.steps,
    trainSteps: agent.trainSteps,
    epsilon: agent.epsilon,
    policy: packMlp(agent.policy),
    target: packMlp(agent.target),
  };
}

function normalizeDataForLoad(data) {
  const policy = {
    dims: data.policy.dims,
    W: data.policy.W.map(toF32),
    b: data.policy.b.map(toF32),
  };
  return {
    ...data,
    policy,
    target: data.target
      ? {
          dims: data.target.dims,
          W: data.target.W.map(toF32),
          b: data.target.b.map(toF32),
        }
      : policy,
  };
}

function mlpToB64Json(m) {
  return {
    dims: m.dims,
    W: m.W.map((w) => f32ToB64(w)),
    b: m.b.map((b) => f32ToB64(b)),
  };
}

// Pour le secours localStorage (JSON) : on stocke les poids en base64 (5× plus compact).
function toJsonStorable(record) {
  const d = record.data;
  return {
    ...record,
    data: {
      version: d.version,
      config: d.config,
      steps: d.steps,
      trainSteps: d.trainSteps,
      epsilon: d.epsilon,
      policy: mlpToB64Json(d.policy),
      target: mlpToB64Json(d.target),
    },
  };
}

// ------------------------------------------------------------------------------
// Couche persistance bas niveau
// ------------------------------------------------------------------------------
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains('models')) {
        database.createObjectStore('models', { keyPath: 'name' });
      }
      if (!database.objectStoreNames.contains('trash')) {
        database.createObjectStore('trash', { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Ouverture IndexedDB impossible'));
    req.onblocked = () => reject(new Error('Base IndexedDB bloquée par un autre onglet'));
  });
}

function idbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function idbRequest(storeNames, mode, fn) {
  const p = new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction IndexedDB annulée'));
    fn(tx);
  });
  pendingWrites.add(p);
  p.then(
    () => pendingWrites.delete(p),
    (err) => {
      pendingWrites.delete(p);
      reportStorageError(err);
    },
  );
  return p;
}

function lsReadAll(prefix) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const rec = JSON.parse(localStorage.getItem(k));
        if (rec && rec.name) out.push(rec);
      }
    }
  } catch (err) {
    reportStorageError(err);
  }
  return out;
}

function persistPut(storeName, record) {
  if (backend === 'idb') {
    return idbRequest(storeName, 'readwrite', (tx) => {
      tx.objectStore(storeName).put(record);
    });
  }
  if (backend === 'ls') {
    try {
      const prefix = storeName === 'trash' ? LS_TRASH_PREFIX : LS_COMPACT_PREFIX;
      localStorage.setItem(prefix + record.name, JSON.stringify(toJsonStorable(record)));
    } catch (err) {
      reportStorageError(err);
    }
  }
  return Promise.resolve();
}

function persistDelete(storeName, name) {
  if (backend === 'idb') {
    return idbRequest(storeName, 'readwrite', (tx) => {
      tx.objectStore(storeName).delete(name);
    });
  }
  if (backend === 'ls') {
    try {
      const prefix = storeName === 'trash' ? LS_TRASH_PREFIX : LS_COMPACT_PREFIX;
      localStorage.removeItem(prefix + name);
    } catch (err) {
      reportStorageError(err);
    }
  }
  return Promise.resolve();
}

export async function flushStorage() {
  while (pendingWrites.size) {
    await Promise.allSettled(Array.from(pendingWrites));
  }
}

// ------------------------------------------------------------------------------
// Migration de l'ancien format localStorage (1,8 Mo / modèle) vers le nouveau
// ------------------------------------------------------------------------------
function sanitizeRewardHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    out.push({ b: num(e.b), m: num(e.m), d: num(e.d), t: num(e.t), w: num(e.w) });
  }
  return out.slice(-120);
}

function normalizeRecord(raw) {
  const agent = DQNAgent.fromJSON(normalizeDataForLoad(raw.data));
  const packed = packAgentData(agent);
  return {
    name: String(raw.name),
    savedAt: raw.savedAt ?? Date.now(),
    steps: raw.steps ?? agent.steps,
    trainSteps: raw.trainSteps ?? agent.trainSteps,
    epsilon: raw.epsilon ?? agent.epsilon,
    bestScore: raw.bestScore ?? 0,
    totalDistance: raw.totalDistance ?? 0,
    episodes: raw.episodes ?? 0,
    scoreHistory: Array.isArray(raw.scoreHistory) ? raw.scoreHistory.slice(-120) : [],
    rewardHistory: sanitizeRewardHistory(raw.rewardHistory),
    ...(raw.deletedAt ? { deletedAt: raw.deletedAt } : {}),
    data: packed,
  };
}

async function migrateLegacyLocalStorage() {
  let legacy = null;
  try {
    legacy = JSON.parse(localStorage.getItem(LEGACY_LS_KEY) ?? 'null');
  } catch {
    legacy = null;
  }
  if (!legacy || typeof legacy !== 'object') return;

  for (const raw of Object.values(legacy)) {
    if (!raw || !raw.name || !raw.data) continue;
    try {
      const rec = normalizeRecord(raw);
      if (!activeCache.has(rec.name)) {
        activeCache.set(rec.name, rec);
        await persistPut('models', rec);
      }
    } catch (err) {
      console.warn(`Migration impossible pour le modèle « ${raw.name} » :`, err);
    }
  }

  try {
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    // ignore
  }
}

export function initStorage() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    activeCache.clear();
    trashCache.clear();

    try {
      db = await openDatabase();
      backend = 'idb';
      db.onversionchange = () => db.close();
      const [models, trashed] = await Promise.all([idbGetAll('models'), idbGetAll('trash')]);
      for (const r of models) {
        if (r && r.name && r.data) activeCache.set(r.name, r);
      }
      for (const r of trashed) {
        if (r && r.name && r.data) trashCache.set(r.name, r);
      }
    } catch (err) {
      console.warn('IndexedDB indisponible, bascule sur le secours localStorage compact :', err);
      db = null;
      try {
        localStorage.getItem('__probe__');
        backend = 'ls';
        for (const r of lsReadAll(LS_COMPACT_PREFIX)) {
          activeCache.set(r.name, normalizeRecord(r));
        }
        for (const r of lsReadAll(LS_TRASH_PREFIX)) {
          trashCache.set(r.name, normalizeRecord(r));
        }
      } catch {
        backend = 'memory';
      }
    }

    await migrateLegacyLocalStorage();
    initialized = true;
    return backend;
  })();
  return initPromise;
}

function ensureInitSync() {
  if (!initialized) {
    // Sécurité : si une fonction est appelée sans initStorage() préalable,
    // on tente de lire l'ancien localStorage à la volée plutôt que de perdre des modèles.
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_LS_KEY) ?? 'null');
      if (legacy && typeof legacy === 'object') {
        for (const raw of Object.values(legacy)) {
          if (raw && raw.name && raw.data && !activeCache.has(raw.name)) {
            try {
              activeCache.set(String(raw.name), normalizeRecord(raw));
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }
}

// ------------------------------------------------------------------------------
// API synchrone côté lecture / écriture (persistée en arrière-plan, flush dispo)
// ------------------------------------------------------------------------------
export function listModels() {
  ensureInitSync();
  return Array.from(activeCache.values()).sort((a, b) => b.savedAt - a.savedAt);
}

export function listTrash() {
  ensureInitSync();
  return Array.from(trashCache.values()).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
}

export function getModel(name) {
  ensureInitSync();
  return activeCache.get(name) ?? null;
}

export function saveModel(name, agent, meta = {}) {
  ensureInitSync();
  const clean = String(name).trim().replace(/\s+/g, '-');
  if (!clean) throw new Error('Le nom du modèle ne peut pas être vide.');

  const record = {
    name: clean,
    savedAt: Date.now(),
    steps: agent.steps,
    trainSteps: agent.trainSteps,
    epsilon: agent.epsilon,
    bestScore: meta.bestScore ?? 0,
    totalDistance: meta.totalDistance ?? 0,
    episodes: meta.episodes ?? 0,
    scoreHistory: Array.isArray(meta.scoreHistory) ? meta.scoreHistory.slice(-120) : [],
    rewardHistory: sanitizeRewardHistory(meta.rewardHistory),
    data: packAgentData(agent),
  };

  activeCache.set(clean, record);
  // On ne touche jamais à la corbeille ici : même si un ancien modèle du même nom
  // s'y trouve, il reste récupérable (restoreModel gère les collisions de noms).
  persistPut('models', record);
  return record;
}

export function loadModel(name) {
  const record = getModel(name);
  if (!record) return null;
  const agent = DQNAgent.fromJSON(normalizeDataForLoad(record.data));
  return { agent, record };
}

// Suppression vers la corbeille (récupérable)
export function moveToTrash(name) {
  ensureInitSync();
  const record = activeCache.get(name);
  if (!record) return false;
  const trashed = { ...record, deletedAt: Date.now() };
  activeCache.delete(name);
  trashCache.set(name, trashed);
  persistDelete('models', name);
  persistPut('trash', trashed);
  return true;
}

// Restauration depuis la corbeille (renomme si le nom est déjà repris)
export function restoreModel(name) {
  ensureInitSync();
  const record = trashCache.get(name);
  if (!record) return null;

  let targetName = name;
  if (activeCache.has(targetName)) {
    let i = 2;
    while (activeCache.has(`${name}-${i}`)) i += 1;
    targetName = `${name}-${i}`;
  }

  const restored = { ...record, name: targetName };
  delete restored.deletedAt;

  trashCache.delete(name);
  activeCache.set(targetName, restored);
  persistDelete('trash', name);
  persistPut('models', restored);
  return restored;
}

// Suppression définitive (depuis n'importe lequel des deux magasins)
export function deleteModel(name) {
  ensureInitSync();
  const inActive = activeCache.delete(name);
  const inTrash = trashCache.delete(name);
  if (inActive) persistDelete('models', name);
  if (inTrash) persistDelete('trash', name);
  return inActive || inTrash;
}

export function emptyTrash() {
  ensureInitSync();
  const names = Array.from(trashCache.keys());
  trashCache.clear();
  for (const n of names) persistDelete('trash', n);
  return names.length;
}

// ------------------------------------------------------------------------------
// Export / import JSON (fichier téléchargé : format base64 compact sans perte ;
// l'import accepte aussi l'ancien format JSON avec tableaux de nombres)
// ------------------------------------------------------------------------------
export function recordToExportJson(record) {
  const d = record.data;
  return {
    format: 'crossy-rl-f32-b64',
    name: record.name,
    savedAt: record.savedAt,
    steps: record.steps,
    trainSteps: record.trainSteps,
    epsilon: record.epsilon,
    bestScore: record.bestScore,
    totalDistance: record.totalDistance,
    episodes: record.episodes,
    scoreHistory: record.scoreHistory ?? [],
    rewardHistory: record.rewardHistory ?? [],
    data: {
      version: d.version ?? 1,
      config: d.config,
      steps: d.steps ?? record.steps,
      trainSteps: d.trainSteps ?? record.trainSteps,
      epsilon: d.epsilon ?? record.epsilon,
      policy: mlpToB64Json(d.policy),
      target: mlpToB64Json(d.target),
    },
  };
}

export function exportModelFile(record) {
  const payload = recordToExportJson(record);
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${record.name}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseImportedModel(text, fallbackName = 'modele-importe') {
  const payload = JSON.parse(text);
  const rawData = payload.data ?? payload;
  if (!rawData || !rawData.policy || !rawData.config) {
    throw new Error('Format de modèle invalide.');
  }

  const norm = normalizeDataForLoad(rawData);
  if (norm.steps === undefined && payload.steps !== undefined) norm.steps = payload.steps;
  if (norm.epsilon === undefined && payload.epsilon !== undefined) norm.epsilon = payload.epsilon;
  if (norm.trainSteps === undefined && payload.trainSteps !== undefined) norm.trainSteps = payload.trainSteps;

  const agent = DQNAgent.fromJSON(norm);
  const rawName =
    typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim().replace(/\s+/g, '-')
      : String(fallbackName).trim().replace(/\s+/g, '-');

  return {
    name: rawName,
    agent,
    meta: {
      bestScore: payload.bestScore ?? 0,
      totalDistance: payload.totalDistance ?? 0,
      episodes: payload.episodes ?? 0,
      scoreHistory: Array.isArray(payload.scoreHistory) ? payload.scoreHistory.slice(-120) : [],
      rewardHistory: sanitizeRewardHistory(payload.rewardHistory),
    },
  };
}
