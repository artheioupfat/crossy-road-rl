import { OBS_SIZE } from './game.js';
import { RNG } from './rng.js';

export const DEFAULT_DQN_CONFIG = {
  gamma: 0.99,
  learningRate: 0.001,
  batchSize: 16,
  capacity: 40_000,
  minReplay: 1_000,
  trainFrequency: 3,
  hidden: [64, 48],
  tau: 0.01,
  epsilonStart: 1.0,
  epsilonEnd: 0.04,
  epsilonDecaySteps: 35_000,
  huberDelta: 1.0,
  gradClip: 10.0,
};

// Bornes pédagogiques de l'architecture choisie par l'utilisateur (couches cachées).
export const ARCH_LIMITS = {
  minHiddenLayers: 1,
  maxHiddenLayers: 6,
  minNeurons: 4,
  maxNeurons: 512,
};

export function normalizeHiddenSizes(hidden, fallback = DEFAULT_DQN_CONFIG.hidden) {
  if (!Array.isArray(hidden) || hidden.length === 0) return fallback.slice();
  const count = Math.max(
    ARCH_LIMITS.minHiddenLayers,
    Math.min(ARCH_LIMITS.maxHiddenLayers, hidden.length),
  );
  const out = [];
  for (let i = 0; i < count; i++) {
    const raw = Number(hidden[i]);
    const fallbackVal = fallback[Math.min(i, fallback.length - 1)] ?? 64;
    const val = Number.isFinite(raw) ? Math.round(raw) : fallbackVal;
    out.push(Math.max(ARCH_LIMITS.minNeurons, Math.min(ARCH_LIMITS.maxNeurons, val)));
  }
  return out;
}

export function countParameters(dims) {
  let total = 0;
  for (let i = 1; i < dims.length; i++) {
    total += dims[i - 1] * dims[i] + dims[i];
  }
  return total;
}

export function formatDims(dims, separator = ' → ') {
  return dims.join(separator);
}

export class MLP {
  constructor(dims, rng) {
    this.dims = dims;
    this.W = [];
    this.b = [];
    this.gW = [];
    this.gb = [];
    this.mW = [];
    this.vW = [];
    this.mb = [];
    this.vb = [];

    for (let l = 1; l < dims.length; l++) {
      const inDim = dims[l - 1];
      const outDim = dims[l];
      const scale = Math.sqrt(2 / inDim);
      const w = new Float32Array(inDim * outDim);
      for (let i = 0; i < w.length; i++) w[i] = (rng.next() * 2 - 1) * scale;
      this.W.push(w);
      this.b.push(new Float32Array(outDim));
      this.gW.push(new Float32Array(inDim * outDim));
      this.gb.push(new Float32Array(outDim));
      this.mW.push(new Float32Array(inDim * outDim));
      this.vW.push(new Float32Array(inDim * outDim));
      this.mb.push(new Float32Array(outDim));
      this.vb.push(new Float32Array(outDim));
    }
    this.activations = dims.map((d) => new Float32Array(d));
    this.deltas = dims.map((d) => new Float32Array(d));
    this.t = 0;
  }

  forward(x) {
    const acts = this.activations;
    acts[0].set(x);
    const layers = this.W.length;
    for (let l = 0; l < layers; l++) {
      const w = this.W[l];
      const b = this.b[l];
      const input = acts[l];
      const out = acts[l + 1];
      const inDim = input.length;
      const outDim = out.length;
      for (let o = 0; o < outDim; o++) {
        let sum = b[o];
        const row = o * inDim;
        for (let i = 0; i < inDim; i++) sum += w[row + i] * input[i];
        out[o] = l === layers - 1 ? sum : sum > 0 ? sum : 0;
      }
    }
    return acts[layers];
  }

  // dOut : gradient de la loss par rapport à la sortie (déjà divisé par batchSize)
  backward(dOut) {
    const layers = this.W.length;
    const acts = this.activations;
    const deltas = this.deltas;
    deltas[layers].set(dOut);

    for (let l = layers - 1; l >= 0; l--) {
      const input = acts[l];
      const delta = deltas[l + 1];
      const gW = this.gW[l];
      const gb = this.gb[l];
      const w = this.W[l];
      const inDim = input.length;
      const outDim = delta.length;

      for (let o = 0; o < outDim; o++) {
        const d = delta[o];
        gb[o] += d;
        const row = o * inDim;
        for (let i = 0; i < inDim; i++) gW[row + i] += d * input[i];
      }

      if (l > 0) {
        const prevDelta = deltas[l];
        prevDelta.fill(0);
        for (let o = 0; o < outDim; o++) {
          const d = delta[o];
          const row = o * inDim;
          for (let i = 0; i < inDim; i++) prevDelta[i] += w[row + i] * d;
        }
        for (let i = 0; i < inDim; i++) {
          if (acts[l][i] <= 0) prevDelta[i] = 0; // dReLU
        }
      }
    }
  }

  zeroGrad() {
    for (let l = 0; l < this.gW.length; l++) {
      this.gW[l].fill(0);
      this.gb[l].fill(0);
    }
  }

  applyAdam(learningRate, gradClip) {
    let normSq = 0;
    for (let l = 0; l < this.gW.length; l++) {
      for (let i = 0; i < this.gW[l].length; i++) normSq += this.gW[l][i] ** 2;
      for (let i = 0; i < this.gb[l].length; i++) normSq += this.gb[l][i] ** 2;
    }
    const norm = Math.sqrt(normSq);
    const scale = norm > gradClip ? gradClip / norm : 1;

    this.t += 1;
    const bc1 = 1 - 0.9 ** this.t;
    const bc2 = 1 - 0.999 ** this.t;
    const step = learningRate * Math.sqrt(bc2) / bc1;

    for (let l = 0; l < this.W.length; l++) {
      const w = this.W[l];
      const b = this.b[l];
      const gW = this.gW[l];
      const gb = this.gb[l];
      const mW = this.mW[l];
      const vW = this.vW[l];
      const mb = this.mb[l];
      const vb = this.vb[l];

      for (let i = 0; i < w.length; i++) {
        const g = gW[i] * scale;
        mW[i] = 0.9 * mW[i] + 0.1 * g;
        vW[i] = 0.999 * vW[i] + 0.001 * g * g;
        w[i] -= step * mW[i] / (Math.sqrt(vW[i]) + 1e-8);
      }
      for (let i = 0; i < b.length; i++) {
        const g = gb[i] * scale;
        mb[i] = 0.9 * mb[i] + 0.1 * g;
        vb[i] = 0.999 * vb[i] + 0.001 * g * g;
        b[i] -= step * mb[i] / (Math.sqrt(vb[i]) + 1e-8);
      }
    }
  }

  softUpdateFrom(source, tau) {
    for (let l = 0; l < this.W.length; l++) {
      const w = this.W[l];
      const b = this.b[l];
      const sw = source.W[l];
      const sb = source.b[l];
      for (let i = 0; i < w.length; i++) w[i] += tau * (sw[i] - w[i]);
      for (let i = 0; i < b.length; i++) b[i] += tau * (sb[i] - b[i]);
    }
  }

  hardCopyFrom(source) {
    for (let l = 0; l < this.W.length; l++) {
      this.W[l].set(source.W[l]);
      this.b[l].set(source.b[l]);
    }
  }

  toJSON() {
    return {
      dims: this.dims,
      W: this.W.map((a) => Array.from(a)),
      b: this.b.map((a) => Array.from(a)),
    };
  }

  static fromJSON(data) {
    const net = new MLP(data.dims, new RNG(1));
    for (let l = 0; l < net.W.length; l++) {
      net.W[l].set(data.W[l]);
      net.b[l].set(data.b[l]);
    }
    return net;
  }
}

export function packObs(obs, out = new Uint8Array(obs.length), offset = 0) {
  for (let i = 0; i < obs.length; i++) {
    const v = obs[i];
    out[offset + i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
  return out;
}

export function unpackObs(packed, out = new Float32Array(packed.length)) {
  for (let i = 0; i < packed.length; i++) out[i] = packed[i] / 255;
  return out;
}

export class ReplayBuffer {
  constructor(capacity, obsSize) {
    this.capacity = capacity;
    this.obsSize = obsSize;
    this.obs = new Uint8Array(capacity * obsSize);
    this.nextObs = new Uint8Array(capacity * obsSize);
    this.actions = new Uint8Array(capacity);
    this.rewards = new Float32Array(capacity);
    this.dones = new Uint8Array(capacity);
    this.ptr = 0;
    this.size = 0;
  }

  add(obs, action, reward, nextObs, done) {
    const idx = this.ptr;
    const offset = idx * this.obsSize;
    packObs(obs, this.obs, offset);
    packObs(nextObs, this.nextObs, offset);
    this.actions[idx] = action;
    this.rewards[idx] = reward;
    this.dones[idx] = done ? 1 : 0;
    this.ptr = (this.ptr + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  sample(batchSize, rng) {
    const idxs = new Int32Array(batchSize);
    for (let i = 0; i < batchSize; i++) idxs[i] = Math.floor(rng.next() * this.size);
    return idxs;
  }
}

export class DQNAgent {
  constructor(options = {}) {
    this.config = { ...DEFAULT_DQN_CONFIG, ...options };
    this.config.hidden = normalizeHiddenSizes(this.config.hidden);
    this.rng = new RNG(options.seed ?? 42);
    this.actionDim = options.actionDim ?? 5;
    this.obsSize = options.obsSize ?? OBS_SIZE;

    const dims = [this.obsSize, ...this.config.hidden, this.actionDim];
    this.policy = new MLP(dims, this.rng);
    this.target = new MLP(dims, this.rng);
    this.target.hardCopyFrom(this.policy);

    this.replay = new ReplayBuffer(this.config.capacity, this.obsSize);
    this.obsBuf = new Float32Array(this.obsSize);
    this.nextBuf = new Float32Array(this.obsSize);
    this.steps = 0;
    this.trainSteps = 0;
    this.lastLoss = 0;
    this.epsilon = this.config.epsilonStart;
  }

  epsilonAt(step = this.steps) {
    const p = Math.min(1, step / Math.max(1, this.config.epsilonDecaySteps));
    return this.config.epsilonEnd + (this.config.epsilonStart - this.config.epsilonEnd) * (1 - p);
  }

  selectAction(obs, epsilon = this.epsilon) {
    if (this.rng.next() < epsilon) return Math.floor(this.rng.next() * this.actionDim);
    return this.argmax(this.policy.forward(obs));
  }

  argmax(values) {
    let best = 0;
    for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
    return best;
  }

  remember(obs, action, reward, nextObs, done) {
    this.replay.add(obs, action, reward, nextObs, done);
    this.steps += 1;
    this.epsilon = this.epsilonAt();
  }

  trainStep() {
    const cfg = this.config;
    if (this.replay.size < cfg.minReplay) return null;

    this.policy.zeroGrad();
    const idxs = this.replay.sample(cfg.batchSize, this.rng);
    const delta = cfg.huberDelta;
    let lossSum = 0;

    for (let b = 0; b < idxs.length; b++) {
      const idx = idxs[b];
      const offset = idx * this.obsSize;
      const obs = unpackObs(
        this.replay.obs.subarray(offset, offset + this.obsSize),
        this.obsBuf,
      );
      const nextObs = unpackObs(
        this.replay.nextObs.subarray(offset, offset + this.obsSize),
        this.nextBuf,
      );
      const action = this.replay.actions[idx];
      const reward = this.replay.rewards[idx];
      const done = this.replay.dones[idx] === 1;

      // Double DQN : sélection avec policy, évaluation avec target
      const nextQPolicy = this.policy.forward(nextObs);
      const bestNextAction = this.argmax(nextQPolicy);
      const nextQTarget = this.target.forward(nextObs);
      const target = reward + (done ? 0 : cfg.gamma * nextQTarget[bestNextAction]);

      // Le forward sur obs doit être le dernier avant backward (les activations sont partagées)
      const q = this.policy.forward(obs);
      const err = q[action] - target;
      lossSum += Math.abs(err) <= delta ? 0.5 * err * err : delta * (Math.abs(err) - 0.5 * delta);

      const dOut = this.policy.deltas[this.policy.deltas.length - 1];
      dOut.fill(0);
      dOut[action] = (Math.abs(err) <= delta ? err : Math.sign(err) * delta) / idxs.length;
      this.policy.backward(dOut);
    }

    this.policy.applyAdam(cfg.learningRate, cfg.gradClip);
    this.target.softUpdateFrom(this.policy, cfg.tau);
    this.trainSteps += 1;
    this.lastLoss = lossSum / idxs.length;
    return this.lastLoss;
  }

  architectureDims() {
    return this.policy.dims.slice();
  }

  toJSON() {
    return {
      version: 1,
      config: { ...this.config, hidden: this.config.hidden.slice() },
      steps: this.steps,
      trainSteps: this.trainSteps,
      epsilon: this.epsilon,
      policy: this.policy.toJSON(),
      target: this.target.toJSON(),
    };
  }

  static fromJSON(data, options = {}) {
    const agent = new DQNAgent({ ...data.config, ...options });
    agent.policy = MLP.fromJSON(data.policy);
    agent.target = data.target ? MLP.fromJSON(data.target) : MLP.fromJSON(data.policy);
    agent.config.hidden = agent.policy.dims.slice(1, -1);
    agent.steps = data.steps ?? 0;
    agent.trainSteps = data.trainSteps ?? 0;
    agent.epsilon = data.epsilon ?? agent.config.epsilonEnd;
    return agent;
  }
}
