import { CAR_STYLES } from './palette.js';
import { RNG } from './rng.js';

export const COLS = 11;
export const VIEW_ROWS = 20;
export const ACTIONS = ['Haut', 'Bas', 'Gauche', 'Droite', 'Attendre'];
export const ACTION_UP = 0;
export const ACTION_DOWN = 1;
export const ACTION_LEFT = 2;
export const ACTION_RIGHT = 3;
export const ACTION_WAIT = 4;

// Observation locale : 9 colonnes x 9 lignes x 8 canaux + 4 scalaires
export const OBS_COLS = 9;
export const OBS_ROWS = 9;
export const OBS_CHANNELS = 8;
export const OBS_SIZE = OBS_COLS * OBS_ROWS * OBS_CHANNELS + 4;

const EASY_ROWS = 7;
const DIFFICULTY_RAMP = 110;
const CHASE_START = -2;

// Barème de récompenses (reward shaping) : la récompense d'un pas est la somme exacte
// de ces composantes. Source unique de vérité pour le jeu et l'affichage pédagogique.
export const REWARD_RULES = Object.freeze({
  newRow: 1.0, // bonus par nouvelle ligne record atteinte
  stepTime: -0.015, // malus de temps appliqué à chaque pas
  waitExtra: -0.03, // malus supplémentaire si le poulet attend
  downExtra: -0.1, // malus supplémentaire si le poulet recule
  death: -3.0, // malus de mort (voiture, train, noyade, bord, poursuite)
});

export function emptyRewardParts() {
  return { forward: 0, time: 0, wait: 0, back: 0, death: 0 };
}

function mod(a, n) {
  return ((a % n) + n) % n;
}

function signedMod(a, n) {
  return mod(a + n / 2, n) - n / 2;
}

export class CrossyGame {
  constructor(options = {}) {
    this.cols = options.cols ?? COLS;
    this.viewRows = options.viewRows ?? VIEW_ROWS;
    this.seed = options.seed ?? 1;
    this.backPressure = options.backPressure ?? true;
    this.rng = new RNG(this.seed);
    this.lanes = new Map();
    this.reset(this.seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.rng = new RNG(seed);
    this.lanes.clear();

    this.player = { x: Math.floor(this.cols / 2), y: 0 };
    this.prevPlayer = { ...this.player };
    this.maxY = 0;
    this.ticks = 0;
    this.episodeReturn = 0;
    this.episodeSteps = 0;
    this.lastRewardParts = emptyRewardParts();
    this.carry = 0;
    this.done = false;
    this.deathReason = null;

    this.chaseY = CHASE_START;
    this.chaseProgress = 0;
    this.topGenerated = -6;

    this.generateUpTo(this.viewRows + 6);
    return this.getObservation();
  }

  difficultyAt(y) {
    return Math.max(0, Math.min(1, (y - EASY_ROWS) / DIFFICULTY_RAMP));
  }

  chaseInterval() {
    const progress = this.difficultyAt(this.maxY);
    return Math.max(5.5, 14 - progress * 7.5);
  }

  laneAt(y) {
    return this.lanes.get(y) ?? null;
  }

  generateUpTo(maxY) {
    while (this.topGenerated < maxY) {
      const y = this.topGenerated + 1;
      this.lanes.set(y, this.sampleLane(y));
      this.topGenerated = y;
    }
  }

  pruneBelow(minY) {
    for (const y of this.lanes.keys()) {
      if (y < minY) this.lanes.delete(y);
    }
  }

  sampleLane(y) {
    if (y <= 3) return { type: 'grass', obstacles: [] };

    const difficulty = this.difficultyAt(y);
    const rng = this.rng;

    if (y <= EASY_ROWS) {
      return rng.bool(0.4) ? this.sampleRoad(y, difficulty * 0.4) : this.sampleGrass(y, 0.03);
    }

    const grassProb = Math.max(0.18, 0.36 - 0.18 * difficulty);
    const waterProb = y < 16 ? 0 : Math.min(0.26, 0.07 + 0.19 * difficulty);
    const railProb = y < 26 ? 0 : 0.05 + 0.04 * difficulty;

    const roll = rng.next();
    if (roll < grassProb) return this.sampleGrass(y, 0.07 + 0.08 * difficulty);
    if (roll < grassProb + waterProb) return this.sampleWater(y, difficulty);
    if (roll < grassProb + waterProb + railProb) return this.sampleRail(y, difficulty);
    return this.sampleRoad(y, difficulty);
  }

  sampleGrass(y, obstacleDensity) {
    const obstacles = [];
    for (let x = 0; x < this.cols; x++) {
      if (this.rng.bool(obstacleDensity) && obstacles.length < 3) {
        obstacles.push({
          x,
          kind: this.rng.bool(0.68) ? 'tree' : 'rock',
          variant: this.rng.int(0, 2),
        });
      }
    }
    return { type: 'grass', obstacles };
  }

  sampleRoad(y, difficulty) {
    const rng = this.rng;
    const isTruck = y > EASY_ROWS + 6 && rng.bool(0.25);
    const style = isTruck
      ? rng.pick(CAR_STYLES.slice(6))
      : rng.pick(CAR_STYLES.slice(0, 6));
    const length = style.length;
    const minPeriod = length + 1.55;
    const period = Math.max(minPeriod, rng.float(3.4, 5.6) - 0.75 * difficulty);
    return {
      type: 'road',
      dir: rng.bool() ? 1 : -1,
      speed: 0.28 + 0.32 * difficulty + rng.float(0, 0.14),
      period,
      offset: rng.float(0, period),
      length,
      style,
    };
  }

  sampleWater(y, difficulty) {
    const rng = this.rng;
    const length = rng.float(2.0, 3.2);
    const period = length + rng.float(1.05, 1.8) - 0.15 * difficulty;
    return {
      type: 'water',
      dir: rng.bool() ? 1 : -1,
      speed: 0.22 + 0.26 * difficulty + rng.float(0, 0.12),
      period: Math.max(length + 0.95, period),
      offset: rng.float(0, period),
      length,
    };
  }

  sampleRail(y, difficulty) {
    const rng = this.rng;
    const waitTicks = Math.max(20, Math.round(rng.float(28, 48) - 10 * difficulty));
    const warnTicks = 10;
    const trainLength = rng.int(3, 5);
    const speed = 3.4 + difficulty;
    const passTicks = (this.cols + 2 * trainLength) / speed;
    return {
      type: 'rail',
      dir: rng.bool() ? 1 : -1,
      waitTicks,
      warnTicks,
      passTicks,
      cycle: waitTicks + warnTicks + passTicks,
      phaseOffset: rng.float(0, waitTicks + warnTicks + passTicks),
      trainLength,
      speed,
    };
  }

  // Position des véhicules / bûches à un instant donné (en ticks, peut être fractionnaire).
  flowPhase(lane, ticks) {
    return mod(lane.offset + lane.dir * lane.speed * ticks, lane.period);
  }

  flowHazard(lane, x, ticks) {
    const phase = this.flowPhase(lane, ticks);
    const dist = Math.abs(signedMod(x + 0.5 - phase, lane.period));
    return dist <= lane.length / 2 + 0.25;
  }

  flowSupport(lane, x, ticks) {
    const phase = this.flowPhase(lane, ticks);
    const dist = Math.abs(signedMod(x + 0.5 - phase, lane.period));
    return dist <= lane.length / 2 + 0.12;
  }

  trainHead(lane, ticks) {
    const phase = mod(ticks + lane.phaseOffset, lane.cycle);
    if (phase < lane.waitTicks + lane.warnTicks) return null;
    const p = (phase - lane.waitTicks - lane.warnTicks) / lane.passTicks;
    return lane.dir > 0
      ? -lane.trainLength + p * (this.cols + 2 * lane.trainLength)
      : this.cols + lane.trainLength - p * (this.cols + 2 * lane.trainLength);
  }

  isWarning(lane, ticks) {
    const phase = mod(ticks + lane.phaseOffset, lane.cycle);
    return phase >= lane.waitTicks && phase < lane.waitTicks + lane.warnTicks;
  }

  laneHazard(lane, x, ticks) {
    if (!lane) return false;
    switch (lane.type) {
      case 'grass':
        return lane.obstacles.some((o) => o.x === x);
      case 'road':
        return this.flowHazard(lane, x, ticks);
      case 'water':
        return !this.flowSupport(lane, x, ticks);
      case 'rail': {
        const head = this.trainHead(lane, ticks);
        if (head === null) return false;
        const low = Math.min(head, head - lane.dir * lane.trainLength) - 0.35;
        const high = Math.max(head, head - lane.dir * lane.trainLength) + 0.35;
        return x + 0.5 >= low && x + 0.5 <= high;
      }
      default:
        return false;
    }
  }

  laneSupport(lane, x, ticks) {
    return lane?.type === 'water' && this.flowSupport(lane, x, ticks);
  }

  getObservation(ticksOffset = 0) {
    const obs = new Float32Array(OBS_SIZE);
    const t = this.ticks + ticksOffset;
    const px = this.player.x;
    const py = this.player.y;
    const xStart = px - Math.floor(OBS_COLS / 2);
    const yStart = py - 2;

    let channelBase = 0;
    for (let r = 0; r < OBS_ROWS; r++) {
      for (let c = 0; c < OBS_COLS; c++) {
        const x = xStart + c;
        const y = yStart + r;
        const i = (r * OBS_COLS + c) * OBS_CHANNELS;
        const outOfBounds = x < 0 || x >= this.cols;
        const lane = outOfBounds ? null : this.laneAt(y);

        if (outOfBounds) {
          obs[i + 1] = 1;
          obs[i + 2] = 1;
          continue;
        }

        if (x === px && y === py) obs[i + 0] = 1;
        obs[i + 1] = this.laneHazard(lane, x, t) ? 1 : 0;
        obs[i + 2] = this.laneHazard(lane, x, t + 1) ? 1 : 0;
        obs[i + 3] = this.laneSupport(lane, x, t) ? 1 : 0;
        obs[i + 4] = this.laneSupport(lane, x, t + 1) ? 1 : 0;
        obs[i + 5] = lane?.type === 'road' ? 1 : 0;
        obs[i + 6] = lane?.type === 'water' ? 1 : 0;
        obs[i + 7] = lane?.type === 'rail' ? 1 : 0;
      }
    }

    const playerLane = this.laneAt(py);
    obs[channelBase + OBS_COLS * OBS_ROWS * OBS_CHANNELS + 0] = px / (this.cols - 1);
    obs[channelBase + OBS_COLS * OBS_ROWS * OBS_CHANNELS + 1] = Math.max(
      0,
      Math.min(1, (py - this.chaseY) / 8),
    );
    obs[channelBase + OBS_COLS * OBS_ROWS * OBS_CHANNELS + 2] = this.difficultyAt(this.maxY);
    obs[channelBase + OBS_COLS * OBS_ROWS * OBS_CHANNELS + 3] = playerLane?.dir
      ? (playerLane.dir + 1) / 2
      : 0.5;

    return obs;
  }

  step(action) {
    if (this.done) {
      this.lastRewardParts = emptyRewardParts();
      return { obs: this.getObservation(), reward: 0, done: true, info: this.info() };
    }

    this.prevPlayer = { ...this.player };
    const delta = [
      [0, 1],
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 0],
    ][action] ?? [0, 0];

    this.player.x = Math.max(0, Math.min(this.cols - 1, this.player.x + delta[0]));
    this.player.y = Math.max(0, this.player.y + delta[1]);
    this.ticks += 1;
    this.episodeSteps += 1;

    const lane = this.laneAt(this.player.y);
    // Le poulet suit la bûche sur laquelle il se trouvait au tick précédent
    // (ou vient de rejoindre) : on teste t-1 et t, sinon un déplacement de
    // bûche peut le faire « lâcher » avant que carry ne déclenche le pas.
    const wasOnLog = this.laneSupport(lane, this.player.x, this.ticks - 1);
    const isOnLog = this.laneSupport(lane, this.player.x, this.ticks);
    if (lane?.type === 'water' && (wasOnLog || isOnLog)) {
      this.carry += lane.dir * lane.speed;
      if (Math.abs(this.carry) >= 1 - 1e-9) {
        const shift = Math.sign(this.carry);
        this.carry -= shift;
        if (Math.abs(this.carry) < 1e-9) this.carry = 0;
        this.player.x += shift;
      }
    } else {
      this.carry = 0;
    }

    if (this.backPressure) {
      this.chaseProgress += 1 / this.chaseInterval();
      while (this.chaseProgress >= 1) {
        this.chaseProgress -= 1;
        this.chaseY += 1;
      }
    }

    this.generateUpTo(Math.max(this.player.y, this.chaseY) + this.viewRows + 6);
    this.pruneBelow(this.chaseY - 5);

    let deathReason = null;
    if (this.player.x < 0 || this.player.x >= this.cols) deathReason = 'bord';
    else if (this.player.y <= this.chaseY) deathReason = 'poursuite';
    else if (this.laneHazard(this.laneAt(this.player.y), this.player.x, this.ticks)) {
      deathReason = lane?.type === 'water' ? 'noe' : lane?.type === 'rail' ? 'train' :
        lane?.type === 'road' ? 'voiture' : 'arbre';
    }

    const parts = emptyRewardParts();
    parts.time = REWARD_RULES.stepTime;
    if (action === ACTION_WAIT) parts.wait = REWARD_RULES.waitExtra;
    if (action === ACTION_DOWN) parts.back = REWARD_RULES.downExtra;
    if (this.player.y > this.maxY) {
      parts.forward = (this.player.y - this.maxY) * REWARD_RULES.newRow;
      this.maxY = this.player.y;
    }
    if (deathReason) {
      parts.death = REWARD_RULES.death;
      this.done = true;
      this.deathReason = deathReason;
    }
    const reward = parts.forward + parts.time + parts.wait + parts.back + parts.death;
    this.lastRewardParts = parts;
    this.episodeReturn += reward;

    return {
      obs: this.getObservation(),
      reward,
      done: this.done,
      info: this.info(),
    };
  }

  info() {
    return {
      score: this.maxY,
      steps: this.episodeSteps,
      episodeReturn: this.episodeReturn,
      deathReason: this.deathReason,
      chaseY: this.chaseY,
      rewardParts: { ...this.lastRewardParts },
    };
  }

  visibleRows() {
    return {
      bottom: Math.max(-5, this.player.y - 6),
      top: this.player.y + 13,
    };
  }
}
