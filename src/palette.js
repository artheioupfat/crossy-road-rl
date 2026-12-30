// Couleurs calibrées sur les textures du clone MIT Expo-Crossy-Road
// (assets/expo_crossy_road) + ombrage par face pour le rendu voxel 3D.

export const PALETTE = {
  grassLight: '#a1cf4c',
  grassDark: '#8bb639',
  grassEdge: '#6d9c2d',
  grassTuft: '#72ab38',
  treeTrunk: '#8a5a3c',
  treeLeafDark: '#2f7a37',
  treeLeafMid: '#4da448',
  treeLeafLight: '#6fc25a',
  rockDark: '#7b8085',
  rockLight: '#a9aeb3',

  roadBase: '#454b4b',
  roadAlt: '#4d5353',
  roadCurb: '#6d7575',
  roadStripe: '#f4f1e5',

  waterBase: '#53b7d2',
  waterLight: '#79d6f0',
  waterFoam: '#d9f6ff',
  logBody: '#9b6a43',
  logTop: '#be8658',
  logEnd: '#d8a677',
  logLine: '#7a4f31',

  railBallast: '#6d6460',
  railTie: '#8b6b4b',
  railMetal: '#d8dee3',
  railSignal: '#30363c',
  railWarning: '#ff4c3b',

  vehicles: {
    blue: '#13c0cf',
    taxi: '#f9d94a',
    green: '#9fcc51',
    orange: '#f28749',
    purple: '#a96bc7',
    red: '#e5534b',
    police: '#f4f6f8',
  },
  windowGlass: '#bfeaf5',
  windowFrame: '#34424a',
  wheel: '#22282b',
  headlight: '#fff3bd',
  taillight: '#e0453c',

  trainBody: '#d94f45',
  trainRoof: '#f07468',
  trainWindow: '#b7e7f2',

  chickenBody: '#ffffff',
  chickenComb: '#df5b5b',
  chickenBeak: '#f08a3c',
  chickenEye: '#241812',

  danger: '#e8423a',
  shadow: 'rgba(12, 26, 32, 0.30)',
  voidBg: '#1a2c34',
};

export const CAR_STYLES = [
  { name: 'blue', color: PALETTE.vehicles.blue, length: 1.05 },
  { name: 'taxi', color: PALETTE.vehicles.taxi, length: 1.05 },
  { name: 'green', color: PALETTE.vehicles.green, length: 1.05 },
  { name: 'orange', color: PALETTE.vehicles.orange, length: 1.05 },
  { name: 'purple', color: PALETTE.vehicles.purple, length: 1.05 },
  { name: 'police', color: PALETTE.vehicles.police, length: 1.05 },
  { name: 'red_truck', color: PALETTE.vehicles.red, length: 1.65 },
  { name: 'blue_truck', color: PALETTE.vehicles.blue, length: 1.65 },
];

export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

// Trois teintes pour les trois faces visibles d'un bloc voxel :
// dessus (lumière), face avant (vers la caméra), face droite (ombre).
export function faces(hex) {
  return {
    top: hex,
    front: shade(hex, -26),
    right: shade(hex, -48),
  };
}
