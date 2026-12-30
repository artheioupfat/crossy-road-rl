import { DQNAgent } from './dqn.js';

const MODELS_KEY = 'crossy-rl-models-v1';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function listModels() {
  const data = read(MODELS_KEY) ?? {};
  return Object.values(data).sort((a, b) => b.savedAt - a.savedAt);
}

export function getModel(name) {
  const data = read(MODELS_KEY) ?? {};
  return data[name] ?? null;
}

export function saveModel(name, agent, meta = {}) {
  const clean = String(name).trim().replace(/\s+/g, '-');
  if (!clean) throw new Error('Le nom du modèle ne peut pas être vide.');
  const data = read(MODELS_KEY) ?? {};
  const record = {
    name: clean,
    savedAt: Date.now(),
    steps: agent.steps,
    trainSteps: agent.trainSteps,
    epsilon: agent.epsilon,
    bestScore: meta.bestScore ?? 0,
    totalDistance: meta.totalDistance ?? 0,
    episodes: meta.episodes ?? 0,
    data: agent.toJSON(),
  };
  data[clean] = record;
  write(MODELS_KEY, data);
  return record;
}

export function loadModel(name) {
  const record = getModel(name);
  if (!record) return null;
  const agent = DQNAgent.fromJSON(record.data);
  return { agent, record };
}

export function deleteModel(name) {
  const data = read(MODELS_KEY) ?? {};
  delete data[name];
  write(MODELS_KEY, data);
}

export function exportModelFile(record) {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${record.name}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedModel(text, fallbackName = 'modele-importe') {
  const payload = JSON.parse(text);
  const data = payload.data ?? payload;
  if (!data.policy || !data.config) throw new Error('Format de modèle invalide.');
  const name = typeof payload.name === 'string' && payload.name.trim()
    ? payload.name.trim().replace(/\s+/g, '-')
    : fallbackName;
  return { name, agent: DQNAgent.fromJSON(data), meta: {
    bestScore: payload.bestScore ?? 0,
    totalDistance: payload.totalDistance ?? 0,
    episodes: payload.episodes ?? 0,
  } };
}
