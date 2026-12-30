# 🚀 Interface Crossy Road RL en JavaScript - 100% JS / Navigateur

## 🎯 Objectif principal
Implémentation complète d'une interface navigateur crossy road avec un agent DQN (Deep Q-Network) entraînement visuel, mode pré-entraînement, stats détaillés et gestion des modèles.

---

## ✅ Fonctionnalités principales

### 1. **Formulaire de création/dénregistrement de modèle**
- Champ `model-name` obligatoire avant sauvegarde
- Validation automatique : si plusieurs modèles existants, le bouton de chargement est bloqué
- Nom avec extension en minuscules (ex: "nourriture-pre")
- Affichage des widgets personnalisés (page-viewer + stat-viewer)

### 2. **Page d'infos utilisateur**
- Widget `models-viewer` : tableau liste des modèles enregistrés
- Widget `stat-viewer` : statistiques en temps réel
- Bouton "Nouveau de zéro" pour départ sur un réseau vierge

### 3. **Widgets de données spécifiques**
```javascript
// ✅ Widget de noms avec options supplémentaires
[data-mode="name"] 
  - widget name (nom du modèle)
  - widget mode-pre-trained (optionnel)
  - widget option-model-name (optionnalité ajoutée)
  
// ✅ Widgets page et stats dans models-viewer

// Stats en temps réel
- stat-steps : nombre de steps depuis le dernier entraînement
- stat-episodes : nombre d'épisodes écoulées
- stat-best : score moyen maximum enregistré
- stat-sps : débit moyen (steps/seconde)
- stat-loss : erreur moyenne dans les apprentissages
- stat-replay : taille du buffer de replay (Uint8Array)
- stat-average : moyenne des 20 derniers scores
- stat-saved-best : meilleur score parmi modèles sauvegardés
- stat-distance-max: maximum de distance parcouru par rapport à la ligne de départ
```

### 4. **Modèle nommé**
- Nom obligatoire pour chaque nouveau modèle (ex: "crossy-v1")
- Validation en temps réel : ne laisser entrer des noms vides si d'autres modèles existent
- Blocage du bouton de chargement si plusieurs modèles avec ce nom déjà sauvegardés

### 5. **Statistiques de parcours**
Entraînement visuel (aperçu live de la politique courante)
Aperçu immédiat (sans limite de steps, seulement le modèle choisi)
- Score max actuel en cases
- Points accumulés par rapport à la ligne de départ
- Mode d'entraînement et mode de jeu avec badge visualisé

---

## 🎨 Design UX/UI

### Couleurs et typographie
```css
--bg: #0d151a (fond très sombre)
--surface: #152128 (fausses surfaces)
--surface-2: #1d2c35 (fausses surfaces 2)
--surface-3: #243640 (fausses surfaces 3)
--border: #2b3e48 (bordures)
--text: #eaf4f6 (texte)
--muted: #8fa8b2 (text gris moyen)
--accent: #5cd6a0 (accentuation)
--accent-dark: #2f8d68 (accent sombre)
--gold: #f9d94a (soutien)
--danger: #e5534b (alarme)
```

### Styles spécifiques

#### Widget de page (models-viewer)
- **Page-viewer** : tableau blanc avec bordures lisses
- **Stat-viewer** : tableau sombre avec accentuation des statistiques
- **Widgets d'interface** : badges à inscriptions, boutons principaux/secondaires
- **Widget de noms** : widget "nom" + widget "mode-pre-trained" (optionnel) + widget "option-model-name"

#### Formulaire de création
- Champ `model-name` obligatoire avec validation
- Bouton "Sauvegarder" à côté du formulaire
- Message d'erreur si le nom est vide ou si plusieurs modèles existants

---

## 🔧 Fonctionnalités techniques

### API Crossy Road RL (src/game.js, src/dqn.js)
```javascript
// Simulation Crossy Road 100% JS
COLS = 11
VIEW_ROWS = 20
ACTIONS = ['Haut', 'Bas', 'Gauche', 'Droite', 'Attendre']

// Observation locale : 9 colonnes x 9 lignes x 8 canaux + 4 scalaires
OBS_SIZE = OBS_COLS * OBS_ROWS * OBS_CHANNELS + 4

// DQN Double DQN avec:
//   - MLP policy target (Adam)
//   - Replay buffer compact (~40k, obsSize=652)
//   - Cible douce + Huber smoothing
//   - ε-greedy sur un intervalle
```

### Engine de simulation (src/renderer.js)
**Projection isométrique oblique façon Crossy Road :**
- `BASE = { dx: 46, dy: 8, sx: 11, h: 30, z: 18 }`
- Chaque case = parallélogrambe avec épaisseur de voxel (30 units)
- 3 faces ombrées : dessus (lumière), avant (vers la caméra), droite (ombre)
- Ombres de véhicules/arbres/bûches

### Système de replay (src/dqn.js, src/storage.js)
```javascript
// ReplayBuffer avec:
//   - capacity ~40k cases (obsSize=652 → 40k × 16 = 640k bytes)
//   - obsBuf, nextBuf : Float32Array(652)
//   - actions, rewards, done

// Models enregistrés par nom:
export function saveModel(name, agent, meta = {}) {
  // Sauvegarde avec stats cumulées (bestScore, totalDistance, episodes)
}

// Import & export JSON :
// parseImportedModel(text, fallbackName = 'modele-importe')
```

### Persistence (src/app.js, src/storage.js)
- `localStorage` pour sauvegardes par nom de modèle
- Sauvegarde en cours : chaque entraînement
- Sauvegarde final au rechargement : `savedAt`, `steps`, `bestScore`, `totalDistance`

---

## 🔍 Tests unitaires (src/app.js, check_syntax.js)

Script qui vérifie l'existence de tous les widgets dans models-viewer:
- Widget "name" avec validation obligatoire
- Widget "mode-pre-trained" optionnel
- Widget "option-model-name" pour optionnalité additionnelle
- Dashboard page avec widget supplémentaire

Testes unitaires :
- Déclenche une alert en cas d'absence de widget
- Vérifie la présence des widgets spécifiques à l'interface
- Test complet de validation dans chaque section