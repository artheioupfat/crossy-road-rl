import {
  CrossyGame,
  ACTION_UP,
  ACTION_DOWN,
  ACTION_LEFT,
  ACTION_RIGHT,
  ACTION_WAIT,
  REWARD_RULES,
  OBS_SIZE,
} from './game.js';
import { CanvasRenderer } from './renderer.js';
import {
  DQNAgent,
  DEFAULT_DQN_CONFIG,
  ARCH_LIMITS,
  normalizeHiddenSizes,
  countParameters,
  formatDims,
} from './dqn.js';
import { HeuristicAgent, getCustomAgent, setCustomAgent } from './agents.js';
import {
  initStorage,
  flushStorage,
  listModels,
  listTrash,
  getModel,
  saveModel,
  loadModel,
  moveToTrash,
  restoreModel,
  deleteModel,
  emptyTrash,
  exportModelFile,
  parseImportedModel,
  setStorageErrorHandler,
} from './storage.js';

// Ouvre IndexedDB (et migre l'ancien localStorage) AVANT toute lecture de modèles.
await initStorage();

// ------------------------------------------------------------------------------
// Raccourcis DOM
// ------------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const els = {
  nav: $('nav'),
  activeModelLabel: $('active-model-label'),

  trainSetup: $('train-setup'),
  trainStage: $('train-stage'),
  setupModelSelect: $('setup-model-select'),
  setupModelInfo: $('setup-model-info'),
  btnSetupLoad: $('btn-setup-load'),
  btnSetupImport: $('btn-setup-import'),
  btnSetupCreate: $('btn-setup-create'),
  setupExistingPanel: $('setup-existing-panel'),
  setupNewPanel: $('setup-new-panel'),
  archLayerCount: $('arch-layer-count'),
  archLayersList: $('arch-layers-list'),
  archPreviewDims: $('arch-preview-dims'),
  archPreviewParams: $('arch-preview-params'),
  archFeedback: $('arch-feedback'),
  archBars: $('arch-bars'),

  trainCanvas: $('train-canvas'),
  trainBadge: $('train-badge'),
  hudTrainScore: $('hud-train-score'),
  hudTrainBest: $('hud-train-best'),
  hudTrainEps: $('hud-train-eps'),
  trainModelSelect: $('train-model-select'),
  btnChangeSetup: $('btn-change-setup'),
  sessionArch: $('session-arch'),
  modelStateTag: $('model-state-tag'),
  modelName: $('model-name'),
  nameFeedback: $('name-feedback'),
  btnSaveModel: $('btn-save-model'),
  sessionTitle: $('session-title'),
  sessionSub: $('session-sub'),
  trainStatus: $('train-status'),
  btnImport: $('btn-import'),
  fileImport: $('file-import'),
  btnExport: $('btn-export'),
  btnDeleteModel: $('btn-delete-model'),
  btnToggleTrain: $('btn-toggle-train'),
  pauseStatus: $('pause-status'),
  speedSlider: $('speed-slider'),
  speedValue: $('speed-value'),
  statSps: $('stat-sps'),
  statSteps: $('stat-steps'),
  statEpisodes: $('stat-episodes'),
  statAvg: $('stat-avg'),
  statReplay: $('stat-replay'),
  statLoss: $('stat-loss'),
  statTotalDistance: $('stat-total-distance'),
  statSavedBest: $('stat-saved-best'),
  chartCanvas: $('chart-canvas'),
  rewardCanvas: $('reward-canvas'),
  rewardLegend: $('reward-legend'),
  rewardAvgBonus: $('reward-avg-bonus'),
  rewardAvgMalus: $('reward-avg-malus'),
  rewardAvgNet: $('reward-avg-net'),
  rewardBreakdown: $('reward-breakdown'),
  rrNewrow: $('rr-newrow'),
  rrTime: $('rr-time'),
  rrWait: $('rr-wait'),
  rrDown: $('rr-down'),
  rrDeath: $('rr-death'),
  rewardNote: $('reward-note'),

  playCanvas: $('play-canvas'),
  playBadge: $('play-badge'),
  hudPlayScore: $('hud-play-score'),
  hudPlayBest: $('hud-play-best'),
  hudPlayMode: $('hud-play-mode'),
  playHint: $('play-hint'),
  deathOverlay: $('death-overlay'),
  deathDetail: $('death-detail'),
  btnReplay: $('btn-replay'),
  playActorSelect: $('play-actor-select'),
  playModeHelp: $('play-mode-help'),
  playModelInfo: $('play-model-info'),
  playScore: $('play-score'),
  playBest: $('play-best'),
  playModelRecord: $('play-model-record'),
  playRounds: $('play-rounds'),
  playReason: $('play-reason'),
  playDeathAt: $('play-death-at'),
  btnRestartPlay: $('btn-restart-play'),
  autoRestartToggle: $('auto-restart-toggle'),
  autoRestartHint: $('auto-restart-hint'),
  playSpeedSlider: $('play-speed-slider'),
  playSpeedValue: $('play-speed-value'),

  modelsCount: $('models-count'),
  modelsFilter: $('models-filter'),
  compareCheckAll: $('compare-check-all'),
  modelsTbody: $('models-tbody'),
  compareCount: $('compare-count'),
  compareEmpty: $('compare-empty'),
  compareContent: $('compare-content'),
  compareThead: $('compare-thead'),
  compareTbody: $('compare-tbody'),
  compareCanvas: $('compare-canvas'),
  compareLegend: $('compare-legend'),
  trashCount: $('trash-count'),
  btnEmptyTrash: $('btn-empty-trash'),
  trashTbody: $('trash-tbody'),

  toast: $('toast'),
};

const NEW_MODEL_OPTION = '__new__';
const ACTION_COUNT = 5;
const PLAY_HUMAN_VALUE = 'mode:human';
const PLAY_DEMO_VALUE = 'demo:heuristic';
const PLAY_SESSION_VALUE = 'session:current';
const PLAY_CUSTOM_VALUE = 'custom:agent';
const AUTO_SAVE_INTERVAL_MS = 2000;
const AUTO_RESTART_DELAY_MS = 1000;

const COMPARE_COLORS = [
  '#58a6ff',
  '#3fb950',
  '#d29922',
  '#f778ba',
  '#a371f7',
  '#39c5cf',
  '#ff7b72',
  '#e3b341',
];

const TRASH_SVG =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M6.5 1.75a.25.25 0 01.25-.25h2.5a.25.25 0 01.25.25V3h-3V1.75zm4.5 0V3h2.25a.75.75 0 010 1.5H2.75a.75.75 0 010-1.5H5V1.75C5 .784 5.784 0 6.75 0h2.5C10.216 0 11 .784 11 1.75zM4.496 6.675a.75.75 0 10-1.492.15l.66 6.6A1.75 1.75 0 005.404 15h5.192c.9 0 1.68-.663 1.74-1.575l.66-6.6a.75.75 0 00-1.492-.15l-.661 6.6a.25.25 0 01-.247.225H5.404a.25.25 0 01-.247-.225l-.661-6.6z"/></svg>';

const DEATH_FULL = {
  voiture: 'Renversé par une voiture',
  train: 'Percuté par un train',
  noe: 'Noyé (tombé à l’eau)',
  arbre: 'Bloqué par un obstacle',
  poursuite: 'Rattrapé par la poursuite',
  bord: 'Sortie du plateau',
};

const DEATH_SHORT = {
  voiture: 'Voiture',
  train: 'Train',
  noe: 'Noyade',
  arbre: 'Obstacle',
  poursuite: 'Poursuite',
  bord: 'Bord',
};

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('fr-FR');

function make(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

// ------------------------------------------------------------------------------
// Notifications toast
// ------------------------------------------------------------------------------
let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
}

setStorageErrorHandler((err) => {
  showToast(`Erreur de sauvegarde disque : ${err?.message || err}`, true);
});

// ------------------------------------------------------------------------------
// État global (déclaré avant tout appel de fonction d'initialisation)
// ------------------------------------------------------------------------------
let activePage = 'home';
// Tant que false, le plateau d'entraînement reste caché derrière l'étape 1
// (choix entre un modèle existant et un réseau vierge dont on définit l'architecture).
let trainSetupConfirmed = false;
let setupMode = 'new'; // 'existing' | 'new'
let archDraft = DEFAULT_DQN_CONFIG.hidden.slice();
let training = false;
let stepsPerSecond = Number(els.speedSlider.value) || 200;

const trainGame = new CrossyGame({ seed: 1 });
const trainRenderer = new CanvasRenderer(els.trainCanvas);
const playGame = new CrossyGame({ seed: 2 });
const playRenderer = new CanvasRenderer(els.playCanvas);
const heuristicAgent = new HeuristicAgent();

let trainAgent = new DQNAgent();
let trainAgentName = null; // non-null => réseau rattaché à un modèle nommé et sauvegardé
let trainBest = 0;
let trainEpisodes = 0;
let totalDistance = 0;
let scoreHistory = [];
// Un élément par épisode terminé : b = bonus (+), m = malus total (-),
// d = part mort (-), t = part temps (-), w = part attente + recul (-).
let rewardHistory = [];
let epRewardAcc = { b: 0, m: 0, d: 0, t: 0, w: 0 };
let rewardMode = 'summary'; // 'summary' | 'causes'
let recentLosses = [];
let trainDeathFlash = 0;
let measuredSps = 0;
let seedCounter = Math.floor(Math.random() * 100000);

let lastSavedSteps = -1;
let lastSavedEpisodes = -1;
let lastSavedAt = null;
let lastAutoSaveTime = 0;

let appClock = performance.now();

let playActorValue = PLAY_HUMAN_VALUE;
let playMode = 'human'; // 'human' | 'ai'
let playAgent = null;
let playUseHeuristic = false;
let playAgentLabel = null;
let playModelBest = null;
let playBest = 0;
let playRounds = 0;
let playDeathFlash = 0;
let playTimer = 0;
let playStepsPerSecond = Number(els.playSpeedSlider.value) || 10;
let autoRestart = els.autoRestartToggle.checked;
let playRestartAt = 0;
let playQueue = [];
let lastDeathReason = null;
let lastDeathScore = null;

let compareSelected = new Set();
let compareInitialized = false;
let compareMode = 'curves';

if (window.CrossyAI) {
  try {
    setCustomAgent(window.CrossyAI);
  } catch (err) {
    console.warn('window.CrossyAI ignoré :', err);
  }
}

// ------------------------------------------------------------------------------
// Utilitaires
// ------------------------------------------------------------------------------
function cleanModelName(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '');
}

function randomSeed() {
  seedCounter = (seedCounter + 1) % 1_000_000_000;
  return (Date.now() % 1000000) + seedCounter;
}

function formatDate(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return '—';
  }
}

function formatTime(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', { hour12: false });
  } catch {
    return '—';
  }
}

function averageOfLast20(history) {
  if (!Array.isArray(history) || !history.length) return 0;
  const slice = history.slice(-20);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function setTrainStatus(text, isError = false) {
  els.trainStatus.textContent = text;
  els.trainStatus.style.color = isError ? '#f85149' : '';
}

function setNameFeedback(text, kind = '') {
  els.nameFeedback.textContent = text;
  els.nameFeedback.classList.remove('error', 'ok');
  if (kind) els.nameFeedback.classList.add(kind);
}

function updateHeaderLabel() {
  if (activePage === 'home') {
    els.activeModelLabel.textContent = '—';
  } else if (activePage === 'play') {
    els.activeModelLabel.textContent =
      playMode === 'human' ? 'Manuel (clavier)' : (playAgentLabel ?? 'IA');
  } else if (activePage === 'train' && !trainSetupConfirmed) {
    els.activeModelLabel.textContent = 'Aucun modèle choisi';
  } else {
    els.activeModelLabel.textContent = trainAgentName ?? 'Nouveau (non nommé)';
  }
}

// ------------------------------------------------------------------------------
// Validation du nom et état du bouton Démarrer
// ------------------------------------------------------------------------------
function validateNewName(raw) {
  const clean = cleanModelName(raw);
  if (!clean) {
    return {
      ok: false,
      name: '',
      reason: 'Nom obligatoire : donnez un nom (lettres, chiffres, tirets) avant de lancer l’entraînement.',
    };
  }
  if (getModel(clean)) {
    return {
      ok: false,
      name: clean,
      reason: `« ${clean} » est déjà un modèle enregistré. Sélectionnez-le dans la liste ci-dessus pour le poursuivre, ou choisissez un autre nom.`,
    };
  }
  return { ok: true, name: clean, reason: '' };
}

function canStartTraining() {
  if (!trainSetupConfirmed) return false;
  if (training) return true;
  if (trainAgentName !== null) return true;
  return validateNewName(els.modelName.value).ok;
}

function refreshTrainControls() {
  const canStart = canStartTraining();
  els.btnToggleTrain.disabled = !canStart;

  if (!trainSetupConfirmed) {
    els.btnToggleTrain.textContent = "Démarrer l'entraînement";
    els.btnToggleTrain.title = 'Validez d’abord l’étape 1 (modèle existant ou modèle vierge).';
    els.pauseStatus.textContent =
      'Étape 1 : choisissez un modèle existant ou créez un réseau vierge pour afficher le plateau.';
  } else if (training) {
    els.btnToggleTrain.textContent = 'Mettre en pause';
    els.btnToggleTrain.title = '';
    els.pauseStatus.textContent = `Entraînement en cours sur « ${trainAgentName} » · sauvegarde auto (2 s) · pause auto en quittant la page.`;
  } else {
    els.btnToggleTrain.textContent =
      trainAgentName !== null && trainAgent.steps > 0
        ? "Reprendre l'entraînement"
        : "Démarrer l'entraînement";
    if (!canStart) {
      els.btnToggleTrain.title =
        'Donnez un nom valide au nouveau modèle ou sélectionnez un modèle enregistré.';
      els.pauseStatus.textContent =
        'Bloqué : sélectionnez un modèle enregistré ou donnez un nom disponible au nouveau modèle.';
    } else {
      els.btnToggleTrain.title = '';
      if (trainAgentName !== null) {
        els.pauseStatus.textContent = `En pause sur « ${trainAgentName} ». Les modifications sont déjà enregistrées.`;
      } else {
        const v = validateNewName(els.modelName.value);
        els.pauseStatus.textContent = `Prêt à démarrer : le modèle « ${v.name} » sera créé et sauvegardé automatiquement.`;
      }
    }
  }

  els.trainBadge.textContent = training ? 'ENTRAÎNEMENT' : 'EN PAUSE';
  refreshSaveButtonsState();
}

function refreshSaveButtonsState() {
  const isSaved = trainAgentName !== null && Boolean(getModel(trainAgentName));
  els.btnExport.disabled = !isSaved;
  els.btnDeleteModel.disabled = !isSaved;
}

function updateTrainIdentityUi() {
  els.modelStateTag.classList.remove('tag-ok', 'tag-warn', 'tag-muted');

  if (trainAgentName !== null) {
    els.modelStateTag.textContent = 'Sauvegarde auto';
    els.modelStateTag.classList.add('tag-ok');
    els.modelName.value = trainAgentName;
    els.modelName.readOnly = true;
    els.modelName.title = 'Nom du modèle rattaché (auto-sauvegardé)';
    setNameFeedback(
      `Modèle rattaché à « ${trainAgentName} » — chaque session est enregistrée automatiquement.`,
      'ok',
    );
    els.sessionTitle.textContent = trainAgentName;
  } else {
    els.modelStateTag.textContent = 'Non enregistré';
    els.modelStateTag.classList.add('tag-muted');
    els.modelName.readOnly = false;
    els.modelName.title = 'Choisissez un nom unique pour ce modèle';
    els.sessionTitle.textContent = trainSetupConfirmed
      ? 'Nouveau modèle vierge (non enregistré)'
      : 'Aucun modèle choisi';
    refreshNameFeedbackForInput();
  }

  const best = bestSavedScore();
  els.statSavedBest.textContent = best === null ? '—' : `${best} cases`;

  refreshTrainControls();
  refreshModelSummary();
  updateHeaderLabel();
}

function refreshNameFeedbackForInput() {
  if (trainAgentName !== null) return;
  const raw = els.modelName.value;
  const v = validateNewName(raw);
  if (v.ok) {
    setNameFeedback(`Nom disponible : « ${v.name} ». L’entraînement pourra démarrer.`, 'ok');
  } else {
    const isDuplicate = raw.trim() !== '' && cleanModelName(raw) !== '';
    setNameFeedback(v.reason, isDuplicate ? 'error' : '');
  }
}

function getRecordDims(record) {
  if (Array.isArray(record?.data?.policy?.dims)) return record.data.policy.dims.slice();
  const hidden = normalizeHiddenSizes(record?.data?.config?.hidden);
  return [OBS_SIZE, ...hidden, ACTION_COUNT];
}

function formatArchLine(dims) {
  return `${formatDims(dims)} · ${fmt(countParameters(dims))} poids`;
}

function refreshModelSummary() {
  els.sessionSub.textContent =
    `${fmt(trainAgent.steps)} steps · ${fmt(trainEpisodes)} épisodes · record ${trainBest} cases`;
  els.sessionArch.textContent = trainSetupConfirmed
    ? formatArchLine(trainAgent.architectureDims())
    : 'Aucune architecture sélectionnée';
  if (trainAgentName !== null && lastSavedAt) {
    setTrainStatus(
      `Sauvegarde automatique active · dernier enregistrement à ${formatTime(lastSavedAt)} (${fmt(lastSavedSteps)} steps).`,
    );
  }
}

// ------------------------------------------------------------------------------
// Sauvegarde continue du modèle en cours
// ------------------------------------------------------------------------------
function persistCurrentTraining({ silent = true } = {}) {
  if (trainAgentName === null) return false;
  try {
    const rec = saveModel(trainAgentName, trainAgent, {
      bestScore: trainBest,
      totalDistance,
      episodes: trainEpisodes,
      scoreHistory,
      rewardHistory,
    });
    lastSavedSteps = rec.steps;
    lastSavedEpisodes = rec.episodes;
    lastSavedAt = rec.savedAt;
    lastAutoSaveTime = appClock;
    refreshSaveButtonsState();
    if (silent && activePage !== 'train') {
      // Pas de re-render lourd si on n'est pas sur la page Entraînement
    } else if (silent) {
      refreshModelSummary();
    }
    if (activePage === 'models') {
      updateModelsTableValuesInPlace();
      drawCompareChart();
    }
    return true;
  } catch (err) {
    setTrainStatus(`Erreur lors de la sauvegarde : ${err.message}`, true);
    if (!silent) showToast(`Sauvegarde impossible : ${err.message}`, true);
    return false;
  }
}

function bindNewModelName(name) {
  trainAgentName = name;
  lastSavedSteps = -1;
  persistCurrentTraining({ silent: false });
  refreshTrainModelSelect();
  refreshPlayActorSelect();
  updateTrainIdentityUi();
}

// ------------------------------------------------------------------------------
// Navigation entre les 4 pages (Accueil, Entraînement, Jeu, Modèles)
// ------------------------------------------------------------------------------
function setPage(page) {
  if (!['home', 'train', 'play', 'models'].includes(page)) return;

  // Quitter la page Entraînement met automatiquement l'entraînement en pause et le sauvegarde.
  if (activePage === 'train' && page !== 'train') {
    const wasTraining = training;
    if (training) {
      setTraining(false); // bascule en pause + persistCurrentTraining immédiat
    } else if (trainAgentName !== null) {
      persistCurrentTraining({ silent: true });
    }
    flushStorage();
    if (wasTraining) {
      showToast('Entraînement mis en pause et sauvegardé (changement de page).');
    }
  }

  activePage = page;

  for (const tab of els.nav.querySelectorAll('.nav-tab')) {
    tab.classList.toggle('active', tab.dataset.page === page);
  }
  $('page-home').classList.toggle('active', page === 'home');
  $('page-train').classList.toggle('active', page === 'train');
  $('page-play').classList.toggle('active', page === 'play');
  $('page-models').classList.toggle('active', page === 'models');

  requestAnimationFrame(() => {
    if (page === 'train') {
      refreshTrainModelSelect();
      refreshTrainBoardVisibility();
      refreshSetupModelSelect();
      refreshTrainStats();
      refreshTrainControls();
      if (trainSetupConfirmed) {
        trainRenderer.resize();
        drawChart();
        drawRewardChart();
        refreshRewardStats();
      }
    } else if (page === 'play') {
      playRenderer.resize();
    } else if (page === 'models') {
      renderModelsPage();
      drawCompareChart();
    }
  });
  updateHeaderLabel();
}

els.nav.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-page]');
  if (btn) setPage(btn.dataset.page);
});

$('btn-home-start').addEventListener('click', () => setPage('train'));
$('btn-home-models').addEventListener('click', () => setPage('models'));

// ------------------------------------------------------------------------------
// Étape 1 de l'onglet Entraînement : modèle existant ou réseau vierge configurable
// ------------------------------------------------------------------------------
function refreshTrainBoardVisibility() {
  const showBoard = Boolean(trainSetupConfirmed);
  els.trainSetup.classList.toggle('hidden', showBoard);
  els.trainStage.classList.toggle('hidden', !showBoard);
  refreshTrainControls();
  refreshModelSummary();
  updateHeaderLabel();
  if (showBoard && activePage === 'train') {
    trainRenderer.resize();
  }
}

function setSetupMode(mode) {
  setupMode = mode === 'new' ? 'new' : 'existing';
  document.querySelectorAll('.seg-btn[data-setup-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setupMode === setupMode);
  });
  els.setupExistingPanel.classList.toggle('hidden', setupMode !== 'existing');
  els.setupNewPanel.classList.toggle('hidden', setupMode !== 'new');
  if (setupMode === 'existing') refreshSetupModelSelect();
  else updateArchPreview();
}

function openTrainSetup(preferredMode = null) {
  setTraining(false);
  if (trainAgentName !== null) {
    persistCurrentTraining({ silent: true });
    flushStorage();
  }
  trainSetupConfirmed = false;
  const mode =
    preferredMode ?? (listModels().length > 0 ? 'existing' : 'new');
  setSetupMode(mode);
  refreshTrainBoardVisibility();
  updateTrainIdentityUi();
  setTrainStatus(
    'Étape 1 : choisissez un modèle existant ou créez un réseau vierge pour afficher le plateau.',
  );
}

function updateSetupExistingInfo() {
  const models = listModels();
  els.btnSetupLoad.disabled = models.length === 0;
  if (!models.length) {
    els.setupModelInfo.textContent =
      'Aucun modèle enregistré pour le moment. Créez un modèle vierge (onglet ci-dessus) ou importez un fichier JSON.';
    return;
  }
  const rec = getModel(els.setupModelSelect.value) ?? models[0];
  if (rec) {
    const dims = getRecordDims(rec);
    els.setupModelInfo.textContent =
      `${formatArchLine(dims)} · ${fmt(rec.steps)} steps · ${fmt(rec.episodes)} épisodes · record ${rec.bestScore} cases.`;
  }
}

function refreshSetupModelSelect() {
  const models = listModels();
  const previous = els.setupModelSelect.value;
  els.setupModelSelect.replaceChildren();

  for (const m of models) {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = `${m.name} (${formatDims(getRecordDims(m), '→')}, record ${m.bestScore})`;
    els.setupModelSelect.appendChild(opt);
  }

  if (models.length) {
    const keep =
      previous && models.some((m) => m.name === previous)
        ? previous
        : trainAgentName && models.some((m) => m.name === trainAgentName)
          ? trainAgentName
          : models[0].name;
    els.setupModelSelect.value = keep;
  }
  updateSetupExistingInfo();
}

function confirmExistingModelFromSetup() {
  const name = els.setupModelSelect.value;
  if (!name) return;

  // Sauvegarde du modèle sortant AVANT lecture disque, pour ne perdre aucun step
  // (y compris lorsqu'on recharge le modèle qui était déjà en mémoire).
  setTraining(false);
  if (trainAgentName !== null) {
    persistCurrentTraining({ silent: true });
    flushStorage();
  }

  const loaded = loadModel(name);
  if (!loaded) {
    showToast(`Modèle « ${name} » introuvable.`, true);
    refreshSetupModelSelect();
    return;
  }

  applyAgentToTraining(loaded.agent, loaded.record.name, loaded.record);
  trainSetupConfirmed = true;
  els.modelName.value = loaded.record.name;
  updateTrainIdentityUi();
  refreshTrainBoardVisibility();
  drawChart();
  drawRewardChart();
  setTrainStatus(
    `Modèle « ${loaded.record.name} » chargé — architecture ${formatDims(loaded.agent.architectureDims())}. Prêt à l’entraînement.`,
  );
  showToast(`Modèle « ${loaded.record.name} » chargé (${formatDims(loaded.agent.architectureDims(), '→')}).`);
}

// -- Concepteur d'architecture (couches cachées et neurones par couche) ---------
const ARCH_FEEDBACK_DEFAULT =
  `Les ${OBS_SIZE} entrées (grille observée) et les ${ACTION_COUNT} sorties (haut, bas, gauche, droite, attendre) sont fixes ; ` +
  `vous choisissez uniquement les couches cachées (${ARCH_LIMITS.minNeurons} à ${ARCH_LIMITS.maxNeurons} neurones par couche).`;

function syncArchDraftFromDom() {
  const inputs = Array.from(els.archLayersList.querySelectorAll('.arch-neuron-input'));
  if (inputs.length) {
    archDraft = inputs.map((inp) => inp.value);
  }
}

function readValidLayerValues() {
  const inputs = Array.from(els.archLayersList.querySelectorAll('.arch-neuron-input'));
  const values = [];
  let errorMsg = '';
  for (const inp of inputs) {
    const raw = String(inp.value).trim();
    const n = Number(raw);
    const ok =
      raw !== '' &&
      Number.isInteger(n) &&
      n >= ARCH_LIMITS.minNeurons &&
      n <= ARCH_LIMITS.maxNeurons;
    inp.classList.toggle('invalid', !ok);
    if (!ok && !errorMsg) {
      errorMsg = `« ${inp.value || 'vide'} » n’est pas valide : chaque couche doit avoir un nombre entier de neurones entre ${ARCH_LIMITS.minNeurons} et ${ARCH_LIMITS.maxNeurons}.`;
    }
    values.push(ok ? n : Math.max(0, Math.round(n) || 0));
  }
  return { ok: errorMsg === '' && values.length >= 1, hidden: values, errorMsg };
}

function renderArchBars(dims) {
  els.archBars.replaceChildren();
  const maxDim = Math.max(...dims, 1);
  dims.forEach((d, i) => {
    const isFixed = i === 0 || i === dims.length - 1;
    const label = i === 0 ? 'Entrée' : i === dims.length - 1 ? 'Sortie' : `Couche ${i}`;
    const row = make('div', `arch-bar-row${isFixed ? ' is-fixed' : ''}`);
    row.appendChild(make('span', '', label));
    const track = make('div', 'arch-track');
    const fill = make('span', 'arch-fill');
    fill.style.width = `${Math.max(2, (d / maxDim) * 100).toFixed(2)}%`;
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(make('span', 'num', String(d)));
    els.archBars.appendChild(row);
  });
}

function updateArchPreview() {
  const v = readValidLayerValues();
  archDraft = Array.from(els.archLayersList.querySelectorAll('.arch-neuron-input')).map((i) => i.value);

  // Barres de proportion dans chaque ligne de couche
  els.archLayersList.querySelectorAll('.arch-layer-row').forEach((row, idx) => {
    const fill = row.querySelector('.arch-fill');
    const val = Math.max(0, Number(archDraft[idx]) || 0);
    if (fill) fill.style.width = `${Math.min(100, (val / ARCH_LIMITS.maxNeurons) * 100).toFixed(2)}%`;
  });

  // Surlignage du préréglage correspondant
  document.querySelectorAll('.arch-preset').forEach((btn) => {
    const p = btn.dataset.preset.split(',').map(Number);
    const same =
      v.ok &&
      p.length === v.hidden.length &&
      p.every((n, i) => n === v.hidden[i]);
    btn.classList.toggle('active', same);
  });

  const dims = [OBS_SIZE, ...v.hidden, ACTION_COUNT];
  els.archPreviewDims.textContent = formatDims(dims);
  els.archPreviewParams.textContent = v.ok ? fmt(countParameters(dims)) : '—';
  els.btnSetupCreate.disabled = !v.ok;

  if (v.ok) {
    els.archFeedback.textContent = ARCH_FEEDBACK_DEFAULT;
    els.archFeedback.classList.remove('error');
    renderArchBars(dims);
  } else {
    els.archFeedback.textContent = v.errorMsg;
    els.archFeedback.classList.add('error');
  }
}

function renderArchEditor() {
  els.archLayersList.replaceChildren();
  archDraft.forEach((val, i) => {
    const row = make('div', 'arch-layer-row');
    const label = make('label', 'arch-layer-label', `Couche cachée ${i + 1}`);
    const inputId = `arch-neurons-${i}`;
    label.setAttribute('for', inputId);

    const controls = make('div', 'arch-layer-controls');
    const input = make('input', 'num-input arch-neuron-input');
    input.type = 'number';
    input.id = inputId;
    input.min = String(ARCH_LIMITS.minNeurons);
    input.max = String(ARCH_LIMITS.maxNeurons);
    input.step = '1';
    input.value = String(val);
    input.dataset.layerIndex = String(i);
    input.setAttribute('aria-label', `Neurones de la couche cachée ${i + 1}`);
    input.addEventListener('input', updateArchPreview);
    controls.appendChild(input);
    controls.appendChild(make('span', 'arch-neuron-unit', 'neurones'));

    const track = make('div', 'arch-track');
    track.setAttribute('aria-hidden', 'true');
    track.appendChild(make('span', 'arch-fill'));
    row.append(label, controls, track);
    els.archLayersList.appendChild(row);
  });
  updateArchPreview();
}

function setArchDraft(sizes) {
  archDraft = normalizeHiddenSizes(sizes).slice();
  els.archLayerCount.value = String(archDraft.length);
  renderArchEditor();
}

els.archLayerCount.addEventListener('change', () => {
  syncArchDraftFromDom();
  const target = Math.max(
    ARCH_LIMITS.minHiddenLayers,
    Math.min(ARCH_LIMITS.maxHiddenLayers, Number(els.archLayerCount.value) || 2),
  );
  const next = [];
  for (let i = 0; i < target; i++) {
    const existing = Number(archDraft[i]);
    next.push(Number.isFinite(existing) && archDraft[i] !== '' ? existing : (archDraft[i - 1] || 64));
  }
  archDraft = next;
  renderArchEditor();
});

document.querySelectorAll('.arch-preset').forEach((btn) => {
  btn.addEventListener('click', () => {
    setArchDraft(btn.dataset.preset.split(',').map(Number));
  });
});

document.querySelectorAll('.seg-btn[data-setup-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setSetupMode(btn.dataset.setupMode));
});

els.setupModelSelect.addEventListener('change', updateSetupExistingInfo);
els.btnSetupLoad.addEventListener('click', confirmExistingModelFromSetup);
els.btnSetupImport.addEventListener('click', () => els.btnImport.click());
$('btn-setup-create').addEventListener('click', confirmNewModelFromSetup);
els.btnChangeSetup.addEventListener('click', () => openTrainSetup());

function confirmNewModelFromSetup() {
  updateArchPreview();
  const v = readValidLayerValues();
  if (!v.ok) return;

  setTraining(false);
  if (trainAgentName !== null) {
    persistCurrentTraining({ silent: true });
    flushStorage();
  }

  const hidden = v.hidden.slice();
  const agent = new DQNAgent({ hidden });
  applyAgentToTraining(agent, null, {
    bestScore: 0,
    totalDistance: 0,
    episodes: 0,
    scoreHistory: [],
    rewardHistory: [],
  });
  trainSetupConfirmed = true;
  els.modelName.value = '';
  updateTrainIdentityUi();
  refreshTrainBoardVisibility();
  drawChart();
  drawRewardChart();

  const dims = agent.architectureDims();
  setTrainStatus(
    `Modèle vierge créé (${formatDims(dims)}) — ${fmt(countParameters(dims))} poids aléatoires. Donnez un nom au modèle pour lancer l’entraînement.`,
  );
  showToast(`Réseau vierge créé : ${formatDims(dims, '→')}`);
  els.modelName.focus();
}

// ------------------------------------------------------------------------------
// Sélection et cycle de vie du modèle d'entraînement
// ------------------------------------------------------------------------------
function refreshTrainModelSelect() {
  const targetVal =
    trainAgentName !== null && getModel(trainAgentName) ? trainAgentName : NEW_MODEL_OPTION;
  if (document.activeElement === els.trainModelSelect) {
    els.trainModelSelect.value = targetVal;
    return;
  }
  const models = listModels();
  els.trainModelSelect.replaceChildren();

  const optNew = document.createElement('option');
  optNew.value = NEW_MODEL_OPTION;
  optNew.textContent = 'Créer un modèle vierge (choisir l’architecture)…';
  els.trainModelSelect.appendChild(optNew);

  if (models.length) {
    const group = document.createElement('optgroup');
    group.label = 'Modèles enregistrés';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.name;
      opt.textContent = `${m.name} — record ${m.bestScore}, ${fmt(m.steps)} steps`;
      group.appendChild(opt);
    }
    els.trainModelSelect.appendChild(group);
  }

  const exists = trainAgentName !== null && models.some((m) => m.name === trainAgentName);
  els.trainModelSelect.value = exists ? trainAgentName : NEW_MODEL_OPTION;
}

function applyAgentToTraining(agent, name, meta = {}) {
  trainAgent = agent;
  trainAgentName = name;
  trainBest = meta.bestScore ?? 0;
  trainEpisodes = meta.episodes ?? 0;
  totalDistance = meta.totalDistance ?? 0;
  scoreHistory = Array.isArray(meta.scoreHistory) ? meta.scoreHistory.slice(-120) : [];
  rewardHistory = Array.isArray(meta.rewardHistory) ? meta.rewardHistory.slice(-120) : [];
  epRewardAcc = { b: 0, m: 0, d: 0, t: 0, w: 0 };
  recentLosses = [];
  measuredSps = 0;
  lastSavedSteps = name !== null ? (meta.steps ?? agent.steps) : -1;
  lastSavedEpisodes = name !== null ? trainEpisodes : -1;
  lastSavedAt = name !== null ? (meta.savedAt ?? null) : null;

  trainGame.reset(randomSeed());
  trainDeathFlash = 0;
  trainTimer = 0;

  refreshTrainModelSelect();
  refreshPlayActorSelect();
  refreshTrainStats();
  updateTrainIdentityUi();
  drawChart();
  drawRewardChart();
  refreshRewardStats();
}

// Sauvegarde le modèle sortant, met en pause et bascule sur la sélection demandée.
function selectTrainingModel(value) {
  if (value === NEW_MODEL_OPTION) {
    // Créer un modèle vierge passe toujours par le choix de l'architecture AVANT le plateau.
    openTrainSetup('new');
    return;
  }

  if (value === trainAgentName) {
    if (!trainSetupConfirmed) {
      trainSetupConfirmed = true;
      refreshTrainBoardVisibility();
    }
    refreshTrainModelSelect();
    return;
  }

  setTraining(false);
  if (trainAgentName !== null) {
    persistCurrentTraining({ silent: true });
    flushStorage();
  }

  const loaded = loadModel(value);
  if (!loaded) {
    showToast(`Modèle « ${value} » introuvable.`, true);
    refreshTrainModelSelect();
    return;
  }

  applyAgentToTraining(loaded.agent, loaded.record.name, loaded.record);
  trainSetupConfirmed = true;
  els.modelName.value = loaded.record.name;
  updateTrainIdentityUi();
  refreshTrainBoardVisibility();
  setTrainStatus(
    `Modèle « ${loaded.record.name} » chargé (${formatDims(loaded.agent.architectureDims())}, enregistré le ${formatDate(loaded.record.savedAt)}) — sauvegarde auto active.`,
  );
}

els.trainModelSelect.addEventListener('change', () => {
  selectTrainingModel(els.trainModelSelect.value);
});

function bestSavedScore() {
  const models = listModels();
  if (!models.length) return null;
  return Math.max(...models.map((m) => m.bestScore ?? 0));
}

// ------------------------------------------------------------------------------
// Boucle d'entraînement
// ------------------------------------------------------------------------------
function doTrainStep() {
  const obs = trainGame.getObservation();
  const action = trainAgent.selectAction(obs, trainAgent.epsilon);
  const { obs: nextObs, reward, done, info } = trainGame.step(action);

  trainAgent.remember(obs, action, reward, nextObs, done);

  const rp = info.rewardParts;
  if (rp) {
    epRewardAcc.b += rp.forward;
    epRewardAcc.d += rp.death;
    epRewardAcc.t += rp.time;
    epRewardAcc.w += rp.wait + rp.back;
    epRewardAcc.m += rp.time + rp.wait + rp.back + rp.death;
  }

  if (trainAgent.steps % (trainAgent.config.trainFrequency || 1) === 0) {
    const loss = trainAgent.trainStep();
    if (loss !== null) {
      recentLosses.push(loss);
      if (recentLosses.length > 50) recentLosses.shift();
    }
  }

  if (info.score > trainBest) trainBest = info.score;

  if (done) {
    trainEpisodes += 1;
    scoreHistory.push(info.score);
    rewardHistory.push({ ...epRewardAcc });
    if (scoreHistory.length > 600) scoreHistory.splice(0, scoreHistory.length - 600);
    if (rewardHistory.length > 600) rewardHistory.splice(0, rewardHistory.length - 600);
    epRewardAcc = { b: 0, m: 0, d: 0, t: 0, w: 0 };
    totalDistance += info.score;
    trainDeathFlash = 0.45;
    trainGame.reset(randomSeed());
  }
}

function setTraining(on) {
  const next = Boolean(on);

  if (next && !training) {
    if (!trainSetupConfirmed) {
      openTrainSetup();
      return;
    }
    // On ne peut JAMAIS lancer un entraînement sans modèle identifié par un nom.
    if (trainAgentName === null) {
      const v = validateNewName(els.modelName.value);
      if (!v.ok) {
        setNameFeedback(v.reason, 'error');
        setTrainStatus('Entraînement refusé : ' + v.reason, true);
        showToast('Donnez un nom valide au modèle avant de lancer l’entraînement.', true);
        refreshTrainControls();
        return;
      }
      bindNewModelName(v.name);
      showToast(`Modèle « ${v.name} » créé — sauvegarde automatique activée.`);
    }
    training = true;
    trainTimer = 0;
    lastSpsTime = appClock;
    stepsSinceMeasure = 0;
    persistCurrentTraining({ silent: false });
  } else if (!next && training) {
    training = false;
    measuredSps = 0;
    // À la pause, on enregistre immédiatement pour ne rien perdre.
    if (trainAgentName !== null) persistCurrentTraining({ silent: false });
  }

  refreshTrainControls();
  refreshModelSummary();
}

function refreshTrainStats() {
  els.hudTrainScore.textContent = trainGame.maxY;
  els.hudTrainBest.textContent = trainBest;
  els.hudTrainEps.textContent = trainAgent.epsilon.toFixed(2);

  els.statSps.textContent = `${fmt(measuredSps)} /s`;
  els.statSteps.textContent = fmt(trainAgent.steps);
  els.statEpisodes.textContent = fmt(trainEpisodes);
  els.statAvg.textContent = averageOfLast20(scoreHistory).toFixed(1);
  els.statReplay.textContent = fmt(trainAgent.replay.size);
  els.statLoss.textContent = recentLosses.length
    ? (recentLosses.reduce((a, b) => a + b, 0) / recentLosses.length).toFixed(3)
    : '—';
  els.statTotalDistance.textContent = fmt(totalDistance);
  els.statSavedBest.textContent = (() => {
    const b = bestSavedScore();
    return b === null ? '—' : `${b} cases`;
  })();

  refreshModelSummary();

  if (document.activeElement !== els.playActorSelect) {
    const optSession = Array.from(els.playActorSelect.options).find(
      (o) => o.value === PLAY_SESSION_VALUE,
    );
    if (optSession) {
      optSession.textContent = `Session d’entraînement actuelle (${fmt(trainAgent.steps)} steps)`;
    }
  }
}

els.btnToggleTrain.addEventListener('click', () => setTraining(!training));

els.speedSlider.addEventListener('input', () => {
  stepsPerSecond = Number(els.speedSlider.value) || 200;
  els.speedValue.textContent = els.speedSlider.value;
});

// ------------------------------------------------------------------------------
// Nom, sauvegarde manuelle, import, export, corbeille depuis la page Entraînement
// ------------------------------------------------------------------------------
els.modelName.addEventListener('input', () => {
  if (trainAgentName !== null) return;
  refreshNameFeedbackForInput();
  refreshTrainControls();
});

els.modelName.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || trainAgentName !== null) return;
  e.preventDefault();
  if (!validateNewName(els.modelName.value).ok) {
    refreshNameFeedbackForInput();
    return;
  }
  // Entrée = créer et enregistrer immédiatement le modèle nommé (sans forcément lancer)
  const v = validateNewName(els.modelName.value);
  setTraining(false);
  bindNewModelName(v.name);
  showToast(`Modèle « ${v.name} » enregistré.`);
});

els.btnSaveModel.addEventListener('click', () => {
  if (trainAgentName !== null) {
    persistCurrentTraining({ silent: false });
    flushStorage();
    showToast(`Modèle « ${trainAgentName} » sauvegardé (${fmt(trainAgent.steps)} steps).`);
    return;
  }
  const v = validateNewName(els.modelName.value);
  if (!v.ok) {
    setNameFeedback(v.reason, 'error');
    setTrainStatus(v.reason, true);
    showToast('Un nom valide est obligatoire pour enregistrer.', true);
    els.modelName.focus();
    refreshTrainControls();
    return;
  }
  setTraining(false);
  bindNewModelName(v.name);
  setTrainStatus(`Modèle « ${v.name} » créé et enregistré. Vous pouvez lancer l’entraînement.`);
  showToast(`Modèle « ${v.name} » enregistré.`);
});

// Déplace un modèle supprimé hors de la liste active : nettoie l'état Train s'il était chargé.
function handleModelTrashed(name) {
  if (trainAgentName === name) {
    setTraining(false);
    applyAgentToTraining(new DQNAgent(), null, {
      bestScore: 0,
      totalDistance: 0,
      episodes: 0,
      scoreHistory: [],
      rewardHistory: [],
    });
    els.modelName.value = '';
    trainSetupConfirmed = false;
    updateTrainIdentityUi();
    openTrainSetup();
    setTrainStatus(
      `Le modèle « ${name} » a été placé dans la corbeille. Choisissez un autre modèle ou créez un réseau vierge à l’étape 1.`,
    );
  }
  refreshTrainModelSelect();
  refreshPlayActorSelect();
  refreshTrainStats();
}

els.btnDeleteModel.addEventListener('click', () => {
  const name = trainAgentName;
  if (!name || !getModel(name)) return;
  moveToTrash(name);
  handleModelTrashed(name);
  showToast(`Modèle « ${name} » placé dans la corbeille (restaurable dans l’onglet Modèles).`);
});

els.btnExport.addEventListener('click', () => {
  if (!trainAgentName) return;
  persistCurrentTraining({ silent: true });
  const record = getModel(trainAgentName);
  if (!record) return;
  try {
    exportModelFile(record);
    showToast(`Export JSON de « ${record.name} » lancé.`);
  } catch (err) {
    showToast(`Export impossible : ${err.message}`, true);
  }
});

els.btnImport.addEventListener('click', () => {
  els.fileImport.value = '';
  els.fileImport.click();
});

els.fileImport.addEventListener('change', async () => {
  const file = els.fileImport.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const fallback = cleanModelName(file.name.replace(/\.json$/i, '')) || 'modele-importe';
    const parsed = parseImportedModel(text, fallback);

    // Ne jamais écraser silencieusement un modèle actif existant à l'import
    let targetName = cleanModelName(parsed.name) || 'modele-importe';
    if (getModel(targetName)) {
      const base = targetName;
      let i = 2;
      while (getModel(`${base}-${i}`)) i += 1;
      targetName = `${base}-${i}`;
    }

    setTraining(false);
    if (trainAgentName !== null) persistCurrentTraining({ silent: true });

    const record = saveModel(targetName, parsed.agent, parsed.meta);
    await flushStorage();
    applyAgentToTraining(parsed.agent, record.name, record);
    trainSetupConfirmed = true;
    els.modelName.value = record.name;
    updateTrainIdentityUi();
    refreshTrainBoardVisibility();
    drawChart();
    drawRewardChart();
    setTrainStatus(
      `Modèle importé : « ${record.name} » (${fmt(record.steps)} steps, ${formatDims(parsed.agent.architectureDims())}) — sauvegarde auto active.`,
    );
    showToast(
      targetName !== cleanModelName(parsed.name)
        ? `Importé sous « ${record.name} » (le nom « ${cleanModelName(parsed.name)} » existait déjà).`
        : `Modèle « ${record.name} » importé.`,
    );
  } catch (err) {
    setTrainStatus(`Import impossible : ${err.message}`, true);
    showToast(`Import impossible : ${err.message}`, true);
  }
});

// ------------------------------------------------------------------------------
// Page Jeu : sélecteur unique manuel / modèle
// ------------------------------------------------------------------------------
function refreshPlayActorSelect() {
  const models = listModels();
  els.playActorSelect.replaceChildren();

  const optHuman = document.createElement('option');
  optHuman.value = PLAY_HUMAN_VALUE;
  optHuman.textContent = 'Mode manuel (clavier)';
  els.playActorSelect.appendChild(optHuman);

  if (models.length) {
    const groupModels = document.createElement('optgroup');
    groupModels.label = 'Modèles enregistrés';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = `model:${m.name}`;
      opt.textContent = `${m.name} (record ${m.bestScore})`;
      groupModels.appendChild(opt);
    }
    els.playActorSelect.appendChild(groupModels);
  }

  const groupOther = document.createElement('optgroup');
  groupOther.label = 'Autres agents';
  const optDemo = document.createElement('option');
  optDemo.value = PLAY_DEMO_VALUE;
  optDemo.textContent = 'Agent de démonstration (heuristique)';
  groupOther.appendChild(optDemo);

  const optSession = document.createElement('option');
  optSession.value = PLAY_SESSION_VALUE;
  optSession.textContent = `Session d’entraînement actuelle (${fmt(trainAgent.steps)} steps)`;
  if (trainSetupConfirmed) groupOther.appendChild(optSession);

  const custom = getCustomAgent();
  if (custom) {
    const optCustom = document.createElement('option');
    optCustom.value = PLAY_CUSTOM_VALUE;
    optCustom.textContent = `${custom.name || 'IA personnalisée'} (window.CrossyAI)`;
    groupOther.appendChild(optCustom);
  }

  els.playActorSelect.appendChild(groupOther);

  const values = Array.from(els.playActorSelect.options).map((o) => o.value);
  if (values.includes(playActorValue)) {
    els.playActorSelect.value = playActorValue;
  } else {
    applyPlayActor(PLAY_HUMAN_VALUE);
  }
}

function applyPlayActor(value) {
  playActorValue = value;
  playQueue = [];
  playUseHeuristic = false;

  if (value === PLAY_HUMAN_VALUE) {
    playMode = 'human';
    playAgent = null;
    playAgentLabel = null;
    playModelBest = null;
    els.playBadge.textContent = 'MODE MANUEL';
    els.hudPlayMode.textContent = 'Manuel';
    els.playHint.textContent = 'Flèches / ZQSD · Espace pour attendre';
    els.playModeHelp.textContent = 'Vous contrôlez directement le poulet au clavier.';
    els.playModelInfo.textContent =
      'Flèches ou ZQSD : se déplacer · Espace : attendre · R : recommencer';
  } else {
    if (value === PLAY_DEMO_VALUE) {
      playAgent = null;
      playUseHeuristic = true;
      playAgentLabel = 'Démonstration';
      playModelBest = null;
      els.playModeHelp.textContent =
        'Politique heuristique intégrée (agents.js) : joue sans entraînement préalable.';
      els.playModelInfo.textContent = 'Heuristique de démonstration · règles fixes de survie';
    } else if (value === PLAY_SESSION_VALUE) {
      if (!trainSetupConfirmed) {
        applyPlayActor(PLAY_HUMAN_VALUE);
        return;
      }
      playAgent = DQNAgent.fromJSON(trainAgent.toJSON());
      playAgentLabel = trainAgentName ? `${trainAgentName} (session)` : 'Session en cours';
      playModelBest = trainBest;
      els.playModeHelp.textContent =
        'Le réseau actuellement en mémoire dans l’onglet Entraînement joue (copie isolée, ε = 0).';
      els.playModelInfo.textContent =
        `${formatDims(playAgent.architectureDims())} · ${fmt(trainAgent.steps)} steps · record ${trainBest} cases`;
    } else if (value.startsWith('model:')) {
      const name = value.slice(6);
      const loaded = loadModel(name);
      if (!loaded) {
        showToast(`Modèle « ${name} » introuvable.`, true);
        applyPlayActor(PLAY_HUMAN_VALUE);
        return;
      }
      playAgent = loaded.agent;
      playAgentLabel = loaded.record.name;
      playModelBest = loaded.record.bestScore ?? 0;
      els.playModeHelp.textContent =
        'Le modèle enregistré sélectionné contrôle le poulet (politique greedy, ε = 0).';
      els.playModelInfo.textContent =
        `${formatDims(playAgent.architectureDims())} · record ${playModelBest} cases · ${fmt(loaded.record.steps)} steps`;
    } else if (value === PLAY_CUSTOM_VALUE) {
      const custom = getCustomAgent();
      if (!custom) {
        applyPlayActor(PLAY_HUMAN_VALUE);
        return;
      }
      playAgent = null;
      playUseHeuristic = false;
      playAgentLabel = custom.name || 'IA personnalisée';
      playModelBest = null;
      els.playModeHelp.textContent =
        'Agent personnalisé défini via window.CrossyAI (voir src/agents.js) : il contrôle le poulet.';
      els.playModelInfo.textContent =
        'Point d’extension JS : selectAction(obs, game) et onStep / onReset optionnels';
    } else {
      applyPlayActor(PLAY_HUMAN_VALUE);
      return;
    }

    playMode = 'ai';
    els.playBadge.textContent = 'MODE IA';
    els.hudPlayMode.textContent = 'IA';
    els.playHint.textContent =
      value === PLAY_CUSTOM_VALUE
        ? `IA : ${playAgentLabel} (personnalisée)`
        : `IA : ${playAgentLabel} (ε = 0)`;
  }

  els.playActorSelect.value = value;
  resetPlayGame();
  updateHeaderLabel();
  refreshPlayStats();
}

els.playActorSelect.addEventListener('change', () => {
  applyPlayActor(els.playActorSelect.value);
});

function resetPlayGame() {
  playGame.reset(randomSeed());
  playTimer = 0;
  playQueue = [];
  playDeathFlash = 0;
  playRestartAt = 0;
  els.deathOverlay.classList.add('hidden');
  if (playMode === 'ai' && !playAgent && !playUseHeuristic) {
    try {
      getCustomAgent()?.onReset?.();
    } catch (err) {
      console.warn('window.CrossyAI.onReset a échoué :', err);
    }
  }
  refreshPlayStats();
}

function updateDeathCard() {
  if (lastDeathReason === null || lastDeathScore === null) return;
  const reasonLabel = DEATH_FULL[lastDeathReason] ?? lastDeathReason;
  let text = `Distance : ${lastDeathScore} cases · ${reasonLabel}`;
  if (autoRestart && playMode === 'ai') {
    text += ' — relance automatique…';
    els.btnReplay.textContent = 'Rejouer';
  } else {
    els.btnReplay.textContent = playMode === 'ai' && !autoRestart ? 'Try again' : 'Rejouer';
  }
  els.deathDetail.textContent = text;
}

function refreshAutoRestartUi() {
  autoRestart = els.autoRestartToggle.checked;
  els.autoRestartHint.textContent = autoRestart
    ? 'Relance automatique du modèle après chaque mort'
    : 'Relance manuelle : bouton « Try again » après une mort du modèle';
}

els.autoRestartToggle.addEventListener('change', () => {
  refreshAutoRestartUi();
  if (playGame.done) {
    if (autoRestart && playMode === 'ai') {
      playRestartAt = appClock + AUTO_RESTART_DELAY_MS;
    } else {
      playRestartAt = 0;
    }
    updateDeathCard();
  }
});

els.playSpeedSlider.addEventListener('input', () => {
  playStepsPerSecond = Number(els.playSpeedSlider.value) || 10;
  els.playSpeedValue.textContent = els.playSpeedSlider.value;
  const tickMs = 1000 / Math.max(1, playStepsPerSecond);
  if (playTimer > tickMs) playTimer = tickMs;
});

function selectPlayAction(obs) {
  if (playAgent) return playAgent.selectAction(obs, 0);
  const custom = getCustomAgent();
  if (custom && !playUseHeuristic) return custom.selectAction(obs, playGame);
  return heuristicAgent.selectAction(obs, playGame);
}

function stepPlayGame() {
  if (playGame.done) return;

  const obs = playGame.getObservation();
  const action = playMode === 'human' ? (playQueue.shift() ?? ACTION_WAIT) : selectPlayAction(obs);

  const { obs: nextObs, reward, done, info } = playGame.step(action);
  if (playMode === 'ai' && !playAgent && !playUseHeuristic) {
    try {
      getCustomAgent()?.onStep?.(obs, action, reward, nextObs, done);
    } catch (err) {
      console.warn('window.CrossyAI.onStep a échoué :', err);
    }
  }

  if (done) {
    playRounds += 1;
    lastDeathReason = info.deathReason;
    lastDeathScore = info.score;
    playDeathFlash = 0.45;
    if (autoRestart && playMode === 'ai') {
      playRestartAt = appClock + AUTO_RESTART_DELAY_MS;
    } else {
      playRestartAt = 0;
    }
    updateDeathCard();
    els.deathOverlay.classList.remove('hidden');
    if (playMode === 'ai' && !autoRestart) {
      els.btnReplay.focus({ preventScroll: true });
    }
  }
}

function refreshPlayStats() {
  const score = playGame.maxY;
  els.hudPlayScore.textContent = score;
  els.hudPlayBest.textContent = playBest;
  els.playScore.textContent = score;
  els.playBest.textContent = playBest;
  els.playModelRecord.textContent = playModelBest === null ? '—' : playModelBest;
  els.playRounds.textContent = playRounds;
  els.playReason.textContent = lastDeathReason ? (DEATH_SHORT[lastDeathReason] ?? lastDeathReason) : '—';
  els.playDeathAt.textContent = lastDeathScore === null ? '—' : lastDeathScore;
}

els.btnReplay.addEventListener('click', () => resetPlayGame());
els.btnRestartPlay.addEventListener('click', () => resetPlayGame());

const KEY_ACTIONS = {
  ArrowUp: ACTION_UP,
  ArrowDown: ACTION_DOWN,
  ArrowLeft: ACTION_LEFT,
  ArrowRight: ACTION_RIGHT,
  KeyW: ACTION_UP,
  KeyZ: ACTION_UP,
  KeyS: ACTION_DOWN,
  KeyA: ACTION_LEFT,
  KeyQ: ACTION_LEFT,
  KeyD: ACTION_RIGHT,
  Space: ACTION_WAIT,
};

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (activePage !== 'play' || playMode !== 'human') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.code === 'KeyR') {
    e.preventDefault();
    resetPlayGame();
    return;
  }

  if (playGame.done) {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      resetPlayGame();
    }
    return;
  }

  const action = KEY_ACTIONS[e.code];
  if (action === undefined) return;

  e.preventDefault();
  if (playQueue.length < 2) playQueue.push(action);
});

// ------------------------------------------------------------------------------
// Page Modèles : tableau, sélection pour comparer, comparaison, corbeille
// ------------------------------------------------------------------------------
function getFilteredModels() {
  const q = els.modelsFilter.value.trim().toLowerCase();
  const all = listModels();
  if (!q) return all;
  return all.filter((m) => m.name.toLowerCase().includes(q));
}

function syncCompareSelection(allModels) {
  if (!compareInitialized) {
    compareSelected = new Set(allModels.map((m) => m.name));
    compareInitialized = true;
  }
  const valid = new Set(allModels.map((m) => m.name));
  for (const name of Array.from(compareSelected)) {
    if (!valid.has(name)) compareSelected.delete(name);
  }
}

function renderModelsTable() {
  const all = listModels();
  syncCompareSelection(all);
  const filtered = getFilteredModels();

  els.modelsCount.textContent = String(all.length);
  els.modelsTbody.replaceChildren();

  if (!filtered.length) {
    const tr = make('tr');
    const td = make(
      'td',
      'empty-cell',
      all.length === 0
        ? 'Aucun modèle enregistré. Nommez un modèle dans l’onglet Entraînement et lancez un entraînement pour le voir apparaître ici.'
        : 'Aucun modèle ne correspond à ce filtre.',
    );
    td.colSpan = 10;
    tr.appendChild(td);
    els.modelsTbody.appendChild(tr);
  }

  for (const m of filtered) {
    const tr = make('tr');
    tr.dataset.modelName = m.name;

    const tdCheck = make('td', 'check-col');
    const cb = make('input');
    cb.type = 'checkbox';
    cb.className = 'compare-check';
    cb.dataset.name = m.name;
    cb.checked = compareSelected.has(m.name);
    cb.setAttribute('aria-label', `Comparer ${m.name}`);
    cb.addEventListener('change', () => {
      if (cb.checked) compareSelected.add(m.name);
      else compareSelected.delete(m.name);
      renderCompareSection();
    });
    tdCheck.appendChild(cb);
    tr.appendChild(tdCheck);

    const tdName = make('td', 'model-name-cell');
    tdName.textContent = m.name;
    if (m.name === trainAgentName) {
      const tag = make('span', 'tag tag-ok');
      tag.textContent = 'entraînement';
      tag.style.marginLeft = '8px';
      tdName.appendChild(tag);
    }
    tr.appendChild(tdName);

    const dims = getRecordDims(m);
    const tdArch = make('td', 'mono arch-cell', formatDims(dims, '→'));
    tdArch.title = `${formatDims(dims)} · ${fmt(countParameters(dims))} poids`;
    tr.appendChild(tdArch);

    tr.appendChild(make('td', 'num', fmt(m.steps)));
    tr.appendChild(make('td', 'num', fmt(m.episodes)));
    tr.appendChild(make('td', 'num', m.bestScore ?? 0));
    tr.appendChild(make('td', 'num', averageOfLast20(m.scoreHistory).toFixed(1)));
    tr.appendChild(make('td', 'num', fmt(m.totalDistance)));
    tr.appendChild(make('td', 'num', Number(m.epsilon ?? 0).toFixed(2)));
    tr.appendChild(make('td', '', formatDate(m.savedAt)));

    const tdActions = make('td', 'actions-col');
    const actions = make('div', 'row-actions');

    const btnTrain = make('button', 'btn small', 'Entraîner');
    btnTrain.type = 'button';
    if (m.name === trainAgentName) btnTrain.classList.add('active-train');
    btnTrain.title = 'Charger ce modèle dans l’onglet Entraînement';
    btnTrain.addEventListener('click', () => {
      selectTrainingModel(m.name);
      setPage('train');
    });

    const btnPlay = make('button', 'btn small', 'Jouer');
    btnPlay.type = 'button';
    btnPlay.title = 'Faire jouer ce modèle dans l’onglet Jeu';
    btnPlay.addEventListener('click', () => {
      applyPlayActor(`model:${m.name}`);
      setPage('play');
    });

    const btnTrash = make('button', 'btn small danger icon-trash');
    btnTrash.type = 'button';
    btnTrash.title = `Placer « ${m.name} » dans la corbeille`;
    btnTrash.setAttribute('aria-label', `Supprimer ${m.name} vers la corbeille`);
    btnTrash.innerHTML = TRASH_SVG;
    btnTrash.addEventListener('click', () => {
      moveToTrash(m.name);
      handleModelTrashed(m.name);
      renderModelsPage();
      showToast(`« ${m.name} » déplacé dans la corbeille.`);
    });

    actions.append(btnTrain, btnPlay, btnTrash);
    tdActions.appendChild(actions);
    tr.appendChild(tdActions);
    els.modelsTbody.appendChild(tr);
  }

  // Case "tout sélectionner" dans l'en-tête
  const checkedCount = filtered.filter((m) => compareSelected.has(m.name)).length;
  els.compareCheckAll.checked = filtered.length > 0 && checkedCount === filtered.length;
  els.compareCheckAll.indeterminate = checkedCount > 0 && checkedCount < filtered.length;
}

els.modelsFilter.addEventListener('input', () => renderModelsTable());

// Met à jour uniquement les cellules numériques existantes (ne casse ni focus ni clic).
function updateModelsTableValuesInPlace() {
  els.modelsCount.textContent = String(listModels().length);
  for (const tr of els.modelsTbody.querySelectorAll('tr[data-model-name]')) {
    const m = getModel(tr.dataset.modelName);
    if (!m) continue;
    const cells = tr.querySelectorAll('td');
    // Indices : 0=check, 1=nom, 2=arch, 3=steps, 4=ep, 5=record, 6=moy, 7=dist, 8=eps, 9=date, 10=actions
    if (cells.length < 11) continue;
    cells[2].textContent = formatDims(getRecordDims(m), '→');
    cells[3].textContent = fmt(m.steps);
    cells[4].textContent = fmt(m.episodes);
    cells[5].textContent = String(m.bestScore ?? 0);
    cells[6].textContent = averageOfLast20(m.scoreHistory).toFixed(1);
    cells[7].textContent = fmt(m.totalDistance);
    cells[8].textContent = Number(m.epsilon ?? 0).toFixed(2);
    cells[9].textContent = formatDate(m.savedAt);
  }
}

els.compareCheckAll.addEventListener('change', () => {
  const filtered = getFilteredModels();
  if (els.compareCheckAll.checked) {
    for (const m of filtered) compareSelected.add(m.name);
  } else {
    for (const m of filtered) compareSelected.delete(m.name);
  }
  renderModelsTable();
  renderCompareSection();
});

// -- Tableau et graphique de comparaison ---------------------------------------
function renderCompareSection() {
  const selected = listModels().filter((m) => compareSelected.has(m.name));

  els.compareCount.textContent =
    `${selected.length} modèle${selected.length > 1 ? 's' : ''} sélectionné${selected.length > 1 ? 's' : ''}`;
  els.compareEmpty.classList.toggle('hidden', selected.length > 0);
  els.compareContent.classList.toggle('hidden', selected.length === 0);

  // Met à jour l'état de la case d'en-tête
  const filtered = getFilteredModels();
  const checkedFiltered = filtered.filter((m) => compareSelected.has(m.name)).length;
  els.compareCheckAll.checked = filtered.length > 0 && checkedFiltered === filtered.length;
  els.compareCheckAll.indeterminate = checkedFiltered > 0 && checkedFiltered < filtered.length;

  if (!selected.length) return;

  els.compareThead.replaceChildren();
  els.compareTbody.replaceChildren();

  const headRow = make('tr');
  headRow.appendChild(make('th', '', 'Métrique'));
  selected.forEach((m, i) => {
    const th = make('th', 'num', m.name);
    th.style.color = COMPARE_COLORS[i % COMPARE_COLORS.length];
    headRow.appendChild(th);
  });
  els.compareThead.appendChild(headRow);

  const metrics = [
    {
      label: 'Architecture',
      get: () => 0,
      fmt: (_v, m) => formatDims(getRecordDims(m)),
      best: null,
    },
    { label: 'Steps', get: (m) => m.steps ?? 0, fmt: fmt, best: 'max' },
    { label: 'Épisodes', get: (m) => m.episodes ?? 0, fmt: fmt, best: 'max' },
    { label: 'Record (cases)', get: (m) => m.bestScore ?? 0, fmt: (v) => String(v), best: 'max' },
    {
      label: 'Moyenne (20)',
      get: (m) => averageOfLast20(m.scoreHistory),
      fmt: (v) => v.toFixed(1),
      best: 'max',
    },
    { label: 'Distance cumulée', get: (m) => m.totalDistance ?? 0, fmt: fmt, best: 'max' },
    { label: 'ε (exploration)', get: (m) => m.epsilon ?? 0, fmt: (v) => v.toFixed(2), best: null },
    {
      label: 'Sauvegardé le',
      get: (m) => m.savedAt ?? 0,
      fmt: (_v, m) => formatDate(m.savedAt),
      best: null,
    },
  ];

  for (const metric of metrics) {
    const tr = make('tr');
    tr.appendChild(make('td', '', metric.label));
    const values = selected.map((m) => metric.get(m));
    const maxVal = Math.max(...values);
    const minVal = Math.min(...values);
    selected.forEach((m, idx) => {
      const td = make('td', 'num', metric.fmt(values[idx], m));
      if (metric.best === 'max' && maxVal > minVal && values[idx] === maxVal) {
        td.classList.add('best');
      }
      tr.appendChild(td);
    });
    els.compareTbody.appendChild(tr);
  }

  drawCompareChart();
}

document.querySelectorAll('.seg-btn[data-cmode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    compareMode = btn.dataset.cmode;
    document.querySelectorAll('.seg-btn[data-cmode]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderCompareSection();
  });
});

function movingAverageSeries(history, win = 20) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < history.length; i++) {
    sum += history[i];
    if (i >= win) sum -= history[i - win];
    out.push(sum / Math.min(i + 1, win));
  }
  return out;
}

function drawCompareChart() {
  if (activePage !== 'models') return;
  const selected = listModels().filter((m) => compareSelected.has(m.name));
  const canvas = els.compareCanvas;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight || 240;
  if (!w || !selected.length) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 32;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const drawGrid = (maxVal, ticks = 4) => {
    ctx.strokeStyle = 'rgba(230, 237, 243, 0.08)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#8b949e';
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    for (let i = 0; i <= ticks; i++) {
      const frac = i / ticks;
      const y = Math.round(padT + plotH * (1 - frac)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(String(Math.round(maxVal * frac)), padL - 6, y + 3);
    }
  };

  els.compareLegend.replaceChildren();

  if (compareMode === 'curves') {
    const seriesList = selected.map((m) => movingAverageSeries(m.scoreHistory || []));
    const maxLen = Math.max(2, ...seriesList.map((s) => s.length));
    const maxValRaw = Math.max(10, ...seriesList.flat());
    const maxVal = Math.ceil(maxValRaw * 1.15);

    drawGrid(maxVal);

    seriesList.forEach((series, idx) => {
      const color = COMPARE_COLORS[idx % COMPARE_COLORS.length];
      if (series.length) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        series.forEach((v, i) => {
          const x = padL + (i / Math.max(1, maxLen - 1)) * plotW;
          const y = padT + plotH - (v / maxVal) * plotH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      const item = make('span', 'legend-item');
      const sw = make('span', 'swatch');
      sw.style.background = color;
      item.appendChild(sw);
      item.appendChild(
        document.createTextNode(
          series.length
            ? `${selected[idx].name} (${series.length} ép.)`
            : `${selected[idx].name} (0 ép.)`,
        ),
      );
      els.compareLegend.appendChild(item);
    });

    ctx.fillStyle = '#8b949e';
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('0', padL, h - 10);
    ctx.textAlign = 'right';
    ctx.fillText(`${maxLen} épisodes (moyenne mobile 20)`, w - padR, h - 10);
  } else {
    // Barres groupées : Record et Moyenne (20)
    const maxValRaw = Math.max(
      10,
      ...selected.map((m) => Math.max(m.bestScore ?? 0, averageOfLast20(m.scoreHistory))),
    );
    const maxVal = Math.ceil(maxValRaw * 1.15);
    drawGrid(maxVal);

    const groupW = plotW / selected.length;
    const barW = Math.min(38, (groupW * 0.6) / 2);
    const yAt = (v) => padT + plotH - (v / maxVal) * plotH;

    selected.forEach((m, i) => {
      const cx = padL + groupW * i + groupW / 2;
      const rec = m.bestScore ?? 0;
      const avg = averageOfLast20(m.scoreHistory);

      ctx.fillStyle = '#58a6ff';
      ctx.fillRect(cx - barW - 2, yAt(rec), barW, padT + plotH - yAt(rec));

      ctx.fillStyle = '#3fb950';
      ctx.fillRect(cx + 2, yAt(avg), barW, padT + plotH - yAt(avg));

      ctx.fillStyle = '#e6edf3';
      ctx.font = '10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(rec), cx - barW / 2 - 2, yAt(rec) - 5);
      ctx.fillText(avg.toFixed(1), cx + barW / 2 + 2, yAt(avg) - 5);

      const label = m.name.length > 14 ? m.name.slice(0, 13) + '…' : m.name;
      ctx.fillStyle = '#8b949e';
      ctx.fillText(label, cx, h - 11);
    });

    for (const [label, color] of [
      ['Record', '#58a6ff'],
      ['Moyenne (20)', '#3fb950'],
    ]) {
      const item = make('span', 'legend-item');
      const sw = make('span', 'swatch');
      sw.style.background = color;
      item.appendChild(sw);
      item.appendChild(document.createTextNode(label));
      els.compareLegend.appendChild(item);
    }
  }
}

// -- Corbeille ------------------------------------------------------------------
function confirmTwice(btn, confirmLabel, onConfirm, resetLabel) {
  if (btn.dataset.confirm === '1') {
    clearTimeout(btn._confirmTimer);
    btn.dataset.confirm = '';
    btn.classList.remove('confirming');
    btn.textContent = resetLabel;
    onConfirm();
    return;
  }
  btn.dataset.confirm = '1';
  btn.classList.add('confirming');
  btn.textContent = confirmLabel;
  clearTimeout(btn._confirmTimer);
  btn._confirmTimer = setTimeout(() => {
    btn.dataset.confirm = '';
    btn.classList.remove('confirming');
    btn.textContent = resetLabel;
  }, 3500);
}

els.btnEmptyTrash.addEventListener('click', () => {
  confirmTwice(els.btnEmptyTrash, 'Confirmer le vidage ?', () => {
    const n = emptyTrash();
    flushStorage();
    renderTrashSection();
    showToast(`${n} modèle(s) supprimé(s) définitivement de la corbeille.`);
  }, 'Vider la corbeille');
});

function renderTrashSection() {
  const trashed = listTrash();
  els.trashCount.textContent = String(trashed.length);
  els.btnEmptyTrash.disabled = trashed.length === 0;
  if (trashed.length === 0) {
    els.btnEmptyTrash.dataset.confirm = '';
    els.btnEmptyTrash.classList.remove('confirming');
    els.btnEmptyTrash.textContent = 'Vider la corbeille';
  }

  els.trashTbody.replaceChildren();

  if (!trashed.length) {
    const tr = make('tr');
    const td = make('td', 'empty-cell', 'La corbeille est vide.');
    td.colSpan = 6;
    tr.appendChild(td);
    els.trashTbody.appendChild(tr);
    return;
  }

  for (const m of trashed) {
    const tr = make('tr');
    tr.appendChild(make('td', 'model-name-cell', m.name));
    tr.appendChild(make('td', 'num', fmt(m.steps)));
    tr.appendChild(make('td', 'num', m.bestScore ?? 0));
    tr.appendChild(make('td', 'num', averageOfLast20(m.scoreHistory).toFixed(1)));
    tr.appendChild(make('td', '', formatDate(m.deletedAt)));

    const tdActions = make('td', 'actions-col');
    const actions = make('div', 'row-actions');

    const btnRestore = make('button', 'btn small', 'Restaurer');
    btnRestore.type = 'button';
    btnRestore.addEventListener('click', () => {
      const restored = restoreModel(m.name);
      if (!restored) return;
      refreshTrainModelSelect();
      refreshPlayActorSelect();
      renderModelsPage();
      showToast(
        restored.name !== m.name
          ? `Modèle restauré sous « ${restored.name} » (le nom « ${m.name} » était déjà repris).`
          : `Modèle « ${m.name} » restauré.`,
      );
    });

    const btnForever = make('button', 'btn small danger', 'Supprimer');
    btnForever.type = 'button';
    btnForever.title = 'Supprimer définitivement (2 clics)';
    btnForever.addEventListener('click', () => {
      confirmTwice(btnForever, 'Confirmer ?', () => {
        deleteModel(m.name);
        flushStorage();
        renderTrashSection();
        showToast(`Modèle « ${m.name} » supprimé définitivement.`);
      }, 'Supprimer');
    });

    actions.append(btnRestore, btnForever);
    tdActions.appendChild(actions);
    tr.appendChild(tdActions);
    els.trashTbody.appendChild(tr);
  }
}

function renderModelsPage() {
  renderModelsTable();
  renderCompareSection();
  renderTrashSection();
}

// ------------------------------------------------------------------------------
// Graphique de progression de l'onglet Entraînement
// ------------------------------------------------------------------------------
function drawChart() {
  const canvas = els.chartCanvas;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight || 160;
  if (!w) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const history = scoreHistory.slice(-120);
  if (!history.length) {
    ctx.fillStyle = '#8b949e';
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Aucun épisode sur ce modèle — lancez l’entraînement', w / 2, h / 2);
    return;
  }

  const startIdx = Math.max(0, scoreHistory.length - 120);
  const avgPoints = [];
  for (let i = startIdx; i < scoreHistory.length; i++) {
    const slice = scoreHistory.slice(Math.max(0, i - 19), i + 1);
    avgPoints.push(slice.reduce((a, b) => a + b, 0) / slice.length);
  }

  const maxVal = Math.max(10, ...history, ...avgPoints);
  const stepX = plotW / 120;
  const barW = Math.max(1, stepX - 1);
  const yAt = (v) => padT + plotH - (v / maxVal) * plotH;

  ctx.strokeStyle = 'rgba(230, 237, 243, 0.07)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#8b949e';
  ctx.font = '10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'right';
  for (const frac of [0, 0.5, 1]) {
    const y = Math.round(padT + plotH * (1 - frac)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(String(Math.round(maxVal * frac)), padL - 6, y + 3);
  }

  ctx.fillStyle = '#4d6a88';
  history.forEach((v, i) => {
    const x = padL + i * stepX;
    const y = yAt(v);
    ctx.fillRect(x, y, barW, Math.max(1, padT + plotH - y));
  });

  ctx.strokeStyle = '#3fb950';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  avgPoints.forEach((v, i) => {
    const x = padL + i * stepX + barW / 2;
    const y = yAt(v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = '#8b949e';
  ctx.textAlign = 'left';
  ctx.fillText(`${history.length} épisode(s) — moyenne mobile 20`, padL, h - 5);
}

// ------------------------------------------------------------------------------
// Courbe des bonus et malus (récompenses RL) de l'onglet Entraînement
// ------------------------------------------------------------------------------
function niceUpperBound(v) {
  if (v <= 1) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const f = v / pow;
  const niceF = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return niceF * pow;
}

function formatSigned(v, digits = 2) {
  const n = Math.abs(v) < 1e-9 ? 0 : v;
  return n > 0 ? `+${n.toFixed(digits)}` : n.toFixed(digits);
}

function setSignedClass(el, v) {
  el.classList.toggle('pos', v > 0.005);
  el.classList.toggle('neg', v < -0.005);
  el.classList.toggle('neu', Math.abs(v) <= 0.005);
}

function updateRewardLegend() {
  const item = (cls, label) =>
    `<span class="legend-item"><span class="swatch ${cls}"></span>${label}</span>`;
  els.rewardLegend.innerHTML =
    rewardMode === 'summary'
      ? [
          item('bonus', 'Bonus (+)'),
          item('malus', 'Malus (-)'),
          item('net', 'Net = bonus + malus'),
        ].join('')
      : [
          item('bonus', 'Cases gagnées'),
          item('malus', 'Morts'),
          item('malus-wait', 'Attente + recul'),
          item('malus-time', 'Temps'),
        ].join('');
}

function drawRewardChart() {
  const canvas = els.rewardCanvas;
  if (!canvas) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight || 180;
  if (!w) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const data = rewardHistory.slice(-120);
  if (!data.length) {
    ctx.fillStyle = '#8b949e';
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Aucun épisode terminé pour l’instant', w / 2, h / 2 + 3);
    ctx.textAlign = 'left';
    ctx.fillText('Bonus au-dessus de 0 · malus en dessous', padL, h - 5);
    return;
  }

  const startIdx = Math.max(0, rewardHistory.length - 120);
  const movAvg = (i, pick) => {
    const idx = startIdx + i;
    const s = Math.max(0, idx - 19);
    let sum = 0;
    for (let k = s; k <= idx; k++) sum += pick(rewardHistory[k]);
    return sum / (idx - s + 1);
  };

  const lines = [];
  const bars = [];
  if (rewardMode === 'summary') {
    lines.push(
      { color: '#3fb950', width: 1.8, pts: data.map((_, i) => movAvg(i, (e) => e.b)) },
      { color: '#f85149', width: 1.8, pts: data.map((_, i) => movAvg(i, (e) => e.m)) },
      { color: '#58a6ff', width: 1.8, pts: data.map((_, i) => movAvg(i, (e) => e.b + e.m)) },
    );
    bars.push(...data.map((e) => e.b + e.m));
  } else {
    lines.push(
      { color: '#3fb950', width: 1.7, pts: data.map((_, i) => movAvg(i, (e) => e.b)) },
      { color: '#f85149', width: 1.7, pts: data.map((_, i) => movAvg(i, (e) => e.d)) },
      { color: '#d29922', width: 1.7, pts: data.map((_, i) => movAvg(i, (e) => e.w)) },
      { color: '#8b949e', width: 1.5, pts: data.map((_, i) => movAvg(i, (e) => e.t)) },
    );
  }

  let maxAbs = 1;
  for (const l of lines) {
    for (const v of l.pts) maxAbs = Math.max(maxAbs, Math.abs(v));
  }
  for (const v of bars) maxAbs = Math.max(maxAbs, Math.abs(v));
  maxAbs = niceUpperBound(maxAbs);

  const yAt = (v) => padT + plotH / 2 - (v / maxAbs) * (plotH / 2);
  const stepX = plotW / 120;
  const barW = Math.max(1, stepX - 0.8);

  ctx.font = '10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'right';
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const val = maxAbs * (1 - 2 * frac);
    const y = Math.round(yAt(val)) + 0.5;
    ctx.strokeStyle = frac === 0.5 ? 'rgba(230, 237, 243, 0.3)' : 'rgba(230, 237, 243, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = frac === 0.5 ? '#c9d1d9' : '#8b949e';
    ctx.fillText(String(Number(val.toFixed(2))), padL - 6, y + 3);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT - 2, plotW, plotH + 4);
  ctx.clip();

  const yZero = yAt(0);
  if (bars.length) {
    ctx.fillStyle = 'rgba(77, 106, 136, 0.42)';
    bars.forEach((v, i) => {
      const x = padL + i * stepX;
      const y = yAt(v);
      const top = Math.min(y, yZero);
      const bh = Math.max(1, Math.abs(yZero - y));
      ctx.fillRect(x, top, barW, bh);
    });
  }

  for (const l of lines) {
    ctx.strokeStyle = l.color;
    ctx.lineWidth = l.width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    l.pts.forEach((v, i) => {
      const x = padL + i * stepX + barW / 2;
      const y = yAt(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#8b949e';
  ctx.textAlign = 'left';
  ctx.fillText(
    rewardMode === 'summary'
      ? `${data.length} ép. · moy. 20 · barres = net`
      : `${data.length} ép. · moyennes sur 20 par cause`,
    padL,
    h - 5,
  );
}

function refreshRewardStats() {
  const last = rewardHistory.slice(-20);
  if (!last.length) {
    els.rewardAvgBonus.textContent = '+0.00';
    els.rewardAvgMalus.textContent = '0.00';
    els.rewardAvgNet.textContent = '0.00';
    setSignedClass(els.rewardAvgBonus, 0);
    setSignedClass(els.rewardAvgMalus, 0);
    setSignedClass(els.rewardAvgNet, 0);
    els.rewardBreakdown.textContent = 'Aucun épisode terminé pour le moment.';
    return;
  }

  const n = last.length;
  const sum = (pick) => last.reduce((acc, e) => acc + pick(e), 0);
  const meanB = sum((e) => e.b) / n;
  const meanM = sum((e) => e.m) / n;
  const meanNet = meanB + meanM;

  els.rewardAvgBonus.textContent = formatSigned(meanB);
  els.rewardAvgMalus.textContent = formatSigned(meanM);
  els.rewardAvgNet.textContent = formatSigned(meanNet);
  setSignedClass(els.rewardAvgBonus, meanB);
  setSignedClass(els.rewardAvgMalus, meanM);
  setSignedClass(els.rewardAvgNet, meanNet);

  const parts = [
    { label: 'morts', mag: Math.max(0, -sum((e) => e.d)) },
    { label: 'attente/recul', mag: Math.max(0, -sum((e) => e.w)) },
    { label: 'temps', mag: Math.max(0, -sum((e) => e.t)) },
  ];
  const totalMag = parts.reduce((acc, p) => acc + p.mag, 0);
  if (totalMag < 1e-9) {
    els.rewardBreakdown.textContent = `Malus sur les ${n} derniers ép. : aucun.`;
  } else {
    const pcts = parts.map((p) => Math.round((p.mag / totalMag) * 100));
    const drift = 100 - pcts.reduce((a, b) => a + b, 0);
    if (drift !== 0) {
      let bestIdx = 0;
      for (let i = 1; i < parts.length; i++) if (parts[i].mag > parts[bestIdx].mag) bestIdx = i;
      pcts[bestIdx] += drift;
    }
    els.rewardBreakdown.textContent =
      `Malus (${n} ép.) : ${parts.map((p, i) => `${p.label} ${pcts[i]} %`).join(' · ')}`;
  }
}

function initRewardRulesUi() {
  const r = REWARD_RULES;
  els.rrNewrow.textContent = r.newRow > 0 ? `+${Number(r.newRow.toFixed(3))}` : String(Number(r.newRow.toFixed(3)));
  els.rrTime.textContent = String(Number(r.stepTime.toFixed(3)));
  els.rrWait.textContent = String(Number(r.waitExtra.toFixed(3)));
  els.rrDown.textContent = String(Number(r.downExtra.toFixed(3)));
  els.rrDeath.textContent = String(Number(r.death.toFixed(3)));

  const forwardNet = Number((r.newRow + r.stepTime).toFixed(3));
  const waitNet = Number((r.stepTime + r.waitExtra).toFixed(3));
  const downNet = Number((r.stepTime + r.downExtra).toFixed(3));
  els.rewardNote.textContent =
    `Net par pas (coût de temps inclus) : nouvelle ligne ${formatSigned(forwardNet, 3)} ` +
    `(${r.newRow >= 0 ? '+' : ''}${r.newRow} - ${Math.abs(r.stepTime)}), attendre ${formatSigned(waitNet, 3)}, reculer ${formatSigned(downNet, 3)}. ` +
    `Le DQN maximise la somme actualisée de ces récompenses (γ = ${DEFAULT_DQN_CONFIG.gamma}).`;
}

document.querySelectorAll('.seg-btn[data-rmode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    rewardMode = btn.dataset.rmode === 'causes' ? 'causes' : 'summary';
    document.querySelectorAll('.seg-btn[data-rmode]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    updateRewardLegend();
    drawRewardChart();
    refreshRewardStats();
  });
});

// ------------------------------------------------------------------------------
// Boucle principale
// ------------------------------------------------------------------------------
let lastFrameTime = performance.now();
let trainTimer = 0;
let lastTrainUiTime = 0;
let lastChartTime = 0;
let lastSpsTime = performance.now();
let stepsSinceMeasure = 0;

function frame(now) {
  appClock = now;
  const dt = Math.min(100, Math.max(0, now - lastFrameTime));
  lastFrameTime = now;

  const stepInterval = 1000 / Math.max(20, stepsPerSecond);
  const maxStepsPerFrame = Math.max(2, Math.ceil(stepsPerSecond / 12));
  if (training && trainSetupConfirmed) {
    trainTimer += dt;
    let count = 0;
    while (trainTimer >= stepInterval && count < maxStepsPerFrame) {
      trainTimer -= stepInterval;
      doTrainStep();
      count += 1;
    }
    if (trainTimer > stepInterval * 3) trainTimer = stepInterval;
    stepsSinceMeasure += count;
  } else {
    trainTimer = 0;
  }

  // Sauvegarde automatique continue pendant l'entraînement (toutes les 2 s).
  if (
    training &&
    trainAgentName !== null &&
    now - lastAutoSaveTime >= AUTO_SAVE_INTERVAL_MS &&
    (trainAgent.steps !== lastSavedSteps || trainEpisodes !== lastSavedEpisodes)
  ) {
    persistCurrentTraining({ silent: true });
  }

  const elapsedMeasure = now - lastSpsTime;
  if (elapsedMeasure >= 500) {
    measuredSps = training ? (stepsSinceMeasure / (elapsedMeasure / 1000)) : 0;
    stepsSinceMeasure = 0;
    lastSpsTime = now;
  }

  trainDeathFlash = Math.max(0, trainDeathFlash - dt / 450);
  const trainAlpha = training ? Math.min(1, trainTimer / stepInterval) : 1;

  if (activePage === 'train') {
    if (trainSetupConfirmed) {
      trainRenderer.render(trainGame, trainAlpha, { deathFlash: trainDeathFlash });
    }
    if (now - lastTrainUiTime >= 120) {
      refreshTrainStats();
      lastTrainUiTime = now;
    }
    if (now - lastChartTime >= 350) {
      if (trainSetupConfirmed) {
        drawChart();
        drawRewardChart();
        refreshRewardStats();
      }
      lastChartTime = now;
    }
  }

  if (activePage === 'play') {
    if (playGame.done && autoRestart && playMode === 'ai' && playRestartAt > 0 && now >= playRestartAt) {
      resetPlayGame();
    }

    const playTickMs = 1000 / Math.max(1, playStepsPerSecond);
    const maxPlayTicksPerFrame = Math.max(2, Math.ceil(playStepsPerSecond / 12));
    if (!playGame.done) {
      playTimer += dt;
      let ticks = 0;
      while (playTimer >= playTickMs && ticks < maxPlayTicksPerFrame && !playGame.done) {
        playTimer -= playTickMs;
        stepPlayGame();
        ticks += 1;
      }
      if (playTimer > playTickMs * 3) playTimer = playTickMs;
      if (playGame.maxY > playBest) playBest = playGame.maxY;
    }

    playDeathFlash = Math.max(0, playDeathFlash - dt / 400);
    const playAlpha = playGame.done ? 1 : Math.min(1, playTimer / playTickMs);
    playRenderer.render(playGame, playAlpha, { deathFlash: playDeathFlash });
    refreshPlayStats();
  }

  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------------------
// Sauvegarde de sécurité à la fermeture / masquage de l'onglet et au resize
// ------------------------------------------------------------------------------
function saveBeforeExit() {
  if (trainAgentName !== null) persistCurrentTraining({ silent: true });
  flushStorage();
}

window.addEventListener('pagehide', saveBeforeExit);
window.addEventListener('beforeunload', saveBeforeExit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveBeforeExit();
});

function handleResize() {
  if (activePage === 'train') {
    if (trainSetupConfirmed) trainRenderer.resize();
    drawChart();
    drawRewardChart();
  } else if (activePage === 'play') {
    playRenderer.resize();
  } else {
    drawCompareChart();
  }
}

window.addEventListener('resize', handleResize);
if (typeof ResizeObserver !== 'undefined') {
  const observer = new ResizeObserver(() => handleResize());
  observer.observe(trainRenderer.canvas.parentElement);
  observer.observe(playRenderer.canvas.parentElement);
}

// ------------------------------------------------------------------------------
// Initialisation
// ------------------------------------------------------------------------------
trainGame.reset(1);
resetPlayGame();
applyAgentToTraining(new DQNAgent(), null, {
  bestScore: 0,
  totalDistance: 0,
  episodes: 0,
  scoreHistory: [],
  rewardHistory: [],
});
trainSetupConfirmed = false;
applyPlayActor(PLAY_HUMAN_VALUE);
setArchDraft(DEFAULT_DQN_CONFIG.hidden);
setSetupMode(listModels().length > 0 ? 'existing' : 'new');
els.modelName.value = '';
updateTrainIdentityUi();
setTraining(false);
refreshTrainBoardVisibility();
setTrainStatus(
  'Étape 1 : choisissez un modèle existant ou créez un réseau vierge pour afficher le plateau.',
);
initRewardRulesUi();
updateRewardLegend();
drawChart();
drawRewardChart();
requestAnimationFrame(frame);
