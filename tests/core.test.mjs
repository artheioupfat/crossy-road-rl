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
import { DQNAgent, DEFAULT_DQN_CONFIG } from '../src/dqn.js';
import { HeuristicAgent } from '../src/agents.js';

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
