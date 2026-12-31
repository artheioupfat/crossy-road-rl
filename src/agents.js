import { ACTION_UP, ACTION_LEFT, ACTION_RIGHT, ACTION_WAIT } from './game.js';

// ============================================================================
// Point d'extension pour brancher ta propre IA :
//   window.CrossyAI = {
//     name: 'Mon algo',
//     selectAction(obs, game) { return 0..4; },   // obligatoire
//     onStep(obs, action, reward, nextObs, done) {}, // optionnel (apprentissage)
//     onReset() {},
//   };
// Ensuite sélectionne « IA personnalisée » dans l'interface.
// ============================================================================

let customAgent = null;

export function setCustomAgent(agent) {
  if (!agent || typeof agent.selectAction !== 'function') {
    throw new Error('Une IA doit implémenter selectAction(obs, game) -> 0..4');
  }
  customAgent = agent;
  return agent;
}

export function getCustomAgent() {
  return customAgent;
}

// Baseline simple : choisit la case la plus sûre sur la ligne du dessus.
// Sert de repère visuel avant que le DQN ne soit entraîné.
export class HeuristicAgent {
  constructor() {
    this.name = 'Heuristique';
  }

  selectAction(_obs, game) {
    const { x, y } = game.player;
    const nextY = y + 1;
    const lane = game.laneAt(nextY);
    if (!lane) return ACTION_WAIT;

    let bestX = x;
    let bestScore = -Infinity;
    for (let cx = 0; cx < game.cols; cx++) {
      const dist = Math.abs(cx - x);
      if (dist > 2) continue;
      const now = game.laneHazard(lane, cx, game.ticks + 1);
      const later = game.laneHazard(lane, cx, game.ticks + 2);
      const support = lane.type === 'water' ? game.laneSupport(lane, cx, game.ticks + 1) : true;
      const score = (support ? 3 : -10) + (now ? -6 : 2) + (later ? -3 : 1) - dist * 0.7;
      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
      }
    }

    if (bestScore < -2) return ACTION_WAIT;
    if (bestX < x) return ACTION_LEFT;
    if (bestX > x) return ACTION_RIGHT;
    return ACTION_UP;
  }
}
