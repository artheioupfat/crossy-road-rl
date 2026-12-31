// Tests unitaires sans dépendance (Node.js natif, node:assert/strict).
// Exécution : npm test ou node tests/core.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CrossyGame,
  REWARD_RULES,
  ACTION_UP,
  ACTION_DOWN,
  ACTION_WAIT,
} from '../src/game.js';
import {
  DQNAgent,
  DEFAULT_DQN_CONFIG,
  ARCH_LIMITS,
  normalizeHiddenSizes,
  countParameters,
  formatDims,
} from '../src/dqn.js';
import { HeuristicAgent } from '../src/agents.js';
import {
  initStorage,
  saveModel,
  loadModel,
  recordToExportJson,
  parseImportedModel,
  deleteModel,
} from '../src/storage.js';

const approx = (a, b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `attendu ${b} (±${eps}), reçu ${a}`);

test('Barème des récompenses : règles documentées et valeurs attendues', () => {
  assert.equal(REWARD_RULES.newRow, 1.0);
  assert.equal(REWARD_RULES.stepTime, -0.015);
  assert.equal(REWARD_RULES.waitExtra, -0.03);
  assert.equal(REWARD_RULES.downExtra, -0.1);
  assert.equal(REWARD_RULES.death, -3.0);
});

test('rewardParts : la somme des composantes égale exactement la récompense reçue', () => {
  const game = new CrossyGame({ seed: 42 });
  for (let i = 0; i < 400; i++) {
    const action = [ACTION_UP, ACTION_WAIT, ACTION_DOWN, 2, 3][i % 5];
    const { reward, done, info } = game.step(action);
    const p = info.rewardParts;
    approx(p.forward + p.time + p.wait + p.back + p.death, reward, 1e-12);

    assert.ok(p.forward >= 0, 'bonus toujours positif ou nul');
    approx(p.time, REWARD_RULES.stepTime);
    assert.equal(p.wait, action === ACTION_WAIT ? REWARD_RULES.waitExtra : 0);
    assert.equal(p.back, action === ACTION_DOWN ? REWARD_RULES.downExtra : 0);
    if (done) {
      approx(p.death, REWARD_RULES.death);
      assert.ok(info.deathReason !== null);
      break;
    }
  }
});

test('Bonus de nouvelle ligne : avancer sur une case libre donne +1 - 0.015', () => {
  const game = new CrossyGame({ seed: 7 });
  // Trouver une graine où le saut initial vers le haut est sûr.
  let advanced = false;
  for (let seed = 1; seed < 80 && !advanced; seed++) {
    game.reset(seed);
    const { reward, done, info } = game.step(ACTION_UP);
    if (!done && info.score === 1) {
      approx(reward, REWARD_RULES.newRow + REWARD_RULES.stepTime, 1e-12);
      approx(info.episodeReturn, reward, 1e-12);
      advanced = true;
    }
  }
  assert.ok(advanced, 'au moins un départ permet une première ligne sûre');
});

test('Malus de recul et attente : pénalités cumulées avec le coût de temps', () => {
  const game = new CrossyGame({ seed: 3 });
  game.player.y = 5;
  game.maxY = 5;
  // S'assurer de ne pas mourir sur le pas courant en testant une ligne herbe si possible
  const waitRes = game.step(ACTION_WAIT);
  if (!waitRes.done) {
    approx(
      waitRes.reward,
      REWARD_RULES.stepTime + REWARD_RULES.waitExtra,
      1e-12,
    );
  }
  game.reset(3);
  game.player.y = 5;
  game.maxY = 5;
  const downRes = game.step(ACTION_DOWN);
  if (!downRes.done && downRes.info.score === 5) {
    approx(
      downRes.reward,
      REWARD_RULES.stepTime + REWARD_RULES.downExtra,
      1e-12,
    );
  }
});

test('Malus de mort : pénalité de -3 appliquée une seule fois à la fin de partie', () => {
  const game = new CrossyGame({ seed: 11 });
  let guard = 0;
  let last = null;
  while (!game.done && guard < 5000) {
    last = game.step(ACTION_WAIT);
    guard++;
  }
  assert.ok(game.done, 'le poulet finit par être rattrapé par la poursuite ou tué');
  assert.ok(last.reward <= REWARD_RULES.death, 'la mort ajoute bien un malus majeur');
  approx(last.info.rewardParts.death, REWARD_RULES.death);
  // Après la fin, step() renvoie 0 sans réappliquer de malus
  const after = game.step(ACTION_UP);
  assert.equal(after.done, true);
  assert.equal(after.reward, 0);
});

test('Configuration DQN par défaut cohérente avec l’affichage pédagogique', () => {
  assert.equal(DEFAULT_DQN_CONFIG.gamma, 0.99);
  assert.equal(DEFAULT_DQN_CONFIG.trainFrequency, 3);
  assert.equal(DEFAULT_DQN_CONFIG.minReplay, 1000);
  assert.equal(DEFAULT_DQN_CONFIG.epsilonStart, 1.0);
  assert.equal(DEFAULT_DQN_CONFIG.epsilonEnd, 0.04);
  assert.equal(DEFAULT_DQN_CONFIG.epsilonDecaySteps, 35_000);
});

test('DQN : sérialisation et restauration sans perte des poids', () => {
  const agent = new DQNAgent();
  const obs = new Float32Array(652).fill(0.25);
  const a1 = agent.selectAction(obs, 0);
  const json = agent.toJSON();
  const restored = DQNAgent.fromJSON(JSON.parse(JSON.stringify(json)));
  const a2 = restored.selectAction(obs, 0);
  assert.equal(a1, a2);
  for (let l = 0; l < agent.policy.W.length; l++) {
    assert.deepEqual(
      Array.from(restored.policy.W[l]),
      Array.from(agent.policy.W[l]),
    );
  }
});

test('Agent de démonstration (heuristique) : produit toujours une action valide', () => {
  const game = new CrossyGame({ seed: 99 });
  const bot = new HeuristicAgent();
  for (let i = 0; i < 200 && !game.done; i++) {
    const a = bot.selectAction(game.getObservation(), game);
    assert.ok(Number.isInteger(a) && a >= 0 && a <= 4);
    game.step(a);
  }
});

test('Architecture personnalisable : limites, normalisation et nombre de paramètres', () => {
  assert.equal(ARCH_LIMITS.minHiddenLayers, 1);
  assert.equal(ARCH_LIMITS.maxHiddenLayers, 6);
  assert.equal(ARCH_LIMITS.minNeurons, 4);
  assert.equal(ARCH_LIMITS.maxNeurons, 512);

  assert.deepEqual(normalizeHiddenSizes(null), [64, 48]);
  assert.deepEqual(normalizeHiddenSizes([]), [64, 48]);
  assert.deepEqual(normalizeHiddenSizes([2, 1000, 32.6]), [4, 512, 33]);
  assert.deepEqual(normalizeHiddenSizes([8, 8, 8, 8, 8, 8, 8, 8]), [8, 8, 8, 8, 8, 8]);

  assert.equal(countParameters([652, 64, 48, 5]), 45_157);
  assert.equal(countParameters([652, 16, 5]), 652 * 16 + 16 + 16 * 5 + 5);
  assert.equal(formatDims([652, 16, 5]), '652 → 16 → 5');
});

test('DQN multi-architectures : création, rétropropagation et sérialisation pour 1 à 6 couches', () => {
  const configs = [[16], [32], [24, 12], [32, 24, 16], [16, 16, 16, 16], [12, 12, 12, 12, 12], [64, 32, 16, 8, 8, 4]];
  for (const hidden of configs) {
    const agent = new DQNAgent({ hidden, minReplay: 16, batchSize: 8, capacity: 500, seed: 7 });
    const expectedDims = [652, ...hidden, 5];
    assert.deepEqual(agent.architectureDims(), expectedDims);
    assert.equal(agent.policy.W.length, hidden.length + 1);
    assert.equal(countParameters(agent.policy.dims), countParameters(expectedDims));

    const wBefore = agent.policy.W[0][0];
    let loss = null;
    let seed = 123;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 120; i++) {
      const obs = new Float32Array(652).map(() => nextRand());
      const next = new Float32Array(652).map(() => nextRand());
      agent.remember(obs, i % 5, (i % 7) - 2, next, i % 11 === 0);
      if (i > 20) {
        const l = agent.trainStep();
        if (l !== null) loss = l;
      }
    }
    assert.ok(loss !== null && Number.isFinite(loss), `loss finie pour ${JSON.stringify(hidden)}`);
    assert.notEqual(agent.policy.W[0][0], wBefore, 'les poids de la 1re couche ont été mis à jour');

    const act = agent.selectAction(new Float32Array(652), 0);
    assert.ok(Number.isInteger(act) && act >= 0 && act < 5);

    const restored = DQNAgent.fromJSON(JSON.parse(JSON.stringify(agent.toJSON())));
    assert.deepEqual(restored.architectureDims(), expectedDims);
    assert.deepEqual(restored.config.hidden, hidden);
    assert.deepEqual(Array.from(restored.policy.W[0]), Array.from(agent.policy.W[0]));
  }
});

test('Persistance et export/import conservent une architecture personnalisée', async () => {
  await initStorage();
  const hidden = [28, 14, 6];
  const agent = new DQNAgent({ hidden, seed: 5 });
  agent.steps = 123;
  saveModel('arch-custom-test', agent, { bestScore: 3, episodes: 4 });

  const loaded = loadModel('arch-custom-test');
  assert.ok(loaded, 'modèle retrouvé dans le stockage');
  assert.deepEqual(loaded.agent.architectureDims(), [652, ...hidden, 5]);
  assert.deepEqual(loaded.agent.config.hidden, hidden);
  assert.equal(loaded.agent.steps, 123);
  assert.deepEqual(Array.from(loaded.agent.policy.W[1]), Array.from(agent.policy.W[1]));

  const exported = recordToExportJson(loaded.record);
  const parsed = parseImportedModel(JSON.stringify(exported), 'fallback');
  assert.deepEqual(parsed.agent.architectureDims(), [652, ...hidden, 5]);
  assert.deepEqual(parsed.agent.config.hidden, hidden);
  assert.deepEqual(
    Array.from(parsed.agent.policy.W[0]),
    Array.from(agent.policy.W[0]),
  );

  deleteModel('arch-custom-test');
});
