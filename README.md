# Crossy Road RL

Implémentation **100 % navigateur** de Crossy Road en rendu **voxel isométrique 3D**, avec un agent **DQN** (Double DQN, JS pur sans dépendance) entraîné en direct : modèles nommés sauvegardés automatiquement, suivi visuel des récompenses (bonus et malus), page de comparaison des modèles et mode Jeu (manuel, modèle ou démonstration). Zéro dépendance externe, zéro build.

## Lancer le jeu

```bash
make run
# équivaut à : vérification make check, lancement de server.js et ouverture du navigateur sur http://localhost:8080
```

Autres façons de lancer :

```bash
npm start                  # démarre server.js sur http://localhost:8080
PORT=8081 make run         # choisir un autre port
python3 -m http.server 8080  # alternative sans Node (puis ouvrir http://localhost:8080)
```

Les modules ES nécessitent un serveur HTTP : ouvrir `index.html` en `file://` ne fonctionne pas.

## Vérifications et tests

```bash
make check    # vérifie la syntaxe de tous les fichiers JS et lance les tests unitaires (node:test)
npm test      # lance uniquement les tests unitaires de tests/core.test.mjs
```

## Interface

Quatre pages accessibles depuis la barre supérieure. Le site s'ouvre toujours sur la page **Accueil**.

### 0. Accueil

- Page d'arrivée sobre qui présente en quelques lignes le projet : apprendre à construire et à configurer un réseau de neurones en l'entraînant sur un jeu façon Crossy Road, en JavaScript pur.
- Rappelle les trois étapes (composer l'architecture, entraîner en observant bonus et malus, comparer les expériences) et propose deux boutons : **« Créer ou choisir un modèle »** (ouvre Entraînement) et **« Voir les modèles »**.

### 1. Entraînement

- **Étape 1 avant le plateau de jeu** : tant qu'aucun choix n'a été validé, le plateau est masqué (remplacé par le panneau « Étape 1 ») et le bouton « Démarrer l'entraînement » est désactivé. Deux options exclusives sont proposées :
  - **Modèle existant** : sélecteur des modèles enregistrés (avec aperçu de l'architecture `entrées → couches → sorties`, nombre de poids, steps, épisodes et record) et bouton **« Charger ce modèle »** qui affiche directement le plateau. Possibilité d'importer un fichier JSON depuis ce même écran.
  - **Modèle vierge** : concepteur d'architecture du réseau neuronal **avant** de voir le plateau :
    - choix du **nombre de couches cachées** (1 à 6) ;
    - choix du **nombre de neurones par couche** (entier de 4 à 512, avec validation en direct et message d'erreur en cas de valeur invalide) ;
    - préréglages rapides (`Petit (16)`, `Défaut (64, 48)`, `Large (128, 64)`, `4 couches (32, 32, 32, 16)`), également modifiables ensuite ;
    - aperçu en direct de la forme complète (ex. `652 → 24 → 40 → 16 → 5`), du **nombre exact de poids et biais à apprendre** et de barres de proportion de chaque couche.
    - Le bouton **« Créer ce modèle vierge »** instancie réellement un `DQNAgent` avec ces couches cachées (`config.hidden` et `policy.dims`), remet les statistiques à zéro, initialise de nouveaux poids aléatoires (`ε = 1`) et affiche enfin le plateau. Il ne reste qu'à donner un nom au modèle pour lancer l'entraînement.
  - Pour créer un autre réseau ou changer de point de départ une fois sur le plateau : bouton **« Nouveau réseau / choisir un autre point de départ »** dans la carte Modèle, ou option **« Créer un modèle vierge (choisir l’architecture)… »** du sélecteur latéral.
  - Seules les **couches cachées** sont configurables : les **652 entrées** (observation de la grille) et les **5 sorties** (haut, bas, gauche, droite, attendre) sont imposées par le jeu. L'architecture choisie est celle réellement entraînée, affichée dans le résumé du modèle et conservée à l'identique lors de la sauvegarde IndexedDB et de l'export/import JSON.
- **Sélecteur latéral « Changer de modèle enregistré »** : charge directement un modèle enregistré (poids, steps, `ε`, épisodes, record, distance cumulée, historiques de scores et de bonus/malus) et affiche le plateau sans repasser par l'étape 1.
- **Nom obligatoire et auto-sauvegarde** : impossible de lancer un entraînement sans nom valide et non déjà utilisé (pour ne pas écraser un modèle existant par accident). Dès le démarrage, le modèle est créé sous ce nom et **sauvegardé automatiquement** toutes les 2 s, à la pause, au changement de modèle ou de page et à la fermeture de l'onglet.
- **Pause automatique en changeant de page** : quitter la page Entraînement (vers Accueil, Jeu ou Modèles) met l'entraînement en pause et sauvegarde immédiatement. Au retour sur Entraînement, il faut cliquer sur « Reprendre l'entraînement ». (Dans un onglet Firefox mis en arrière-plan ou minimisé, `requestAnimationFrame` est ralenti par le navigateur.)
- **Cadence d'entraînement** (curseur 20 à 1 500 steps/s, 200 par défaut) : règle le nombre de décisions simulées par seconde. Tout l'apprentissage est compté en steps, jamais en temps réel (voir « Hyperparamètres DQN » ci-dessous).
- **Progression** : courbe des cases par épisode (barres brutes + moyenne mobile sur 20 épisodes).
- **Bonus et malus** : courbe des récompenses perçues pendant l'entraînement, mise à jour en direct et sauvegardée avec chaque modèle (120 derniers épisodes).
  - Mode **Résumé** : trois courbes (moyennes mobiles sur 20 épisodes) — **Bonus** en vert au-dessus de zéro, **Malus** en rouge en dessous de zéro, **Net (bonus + malus)** en bleu — ainsi que les barres de récompense nette brute par épisode. L'axe zéro est symétrique pour comparer directement gains et pertes.
  - Mode **Par cause** : contribution moyenne de chaque source sur l'épisode — cases gagnées (vert), morts (rouge), attente + recul (orange), temps écoulé (gris).
  - Sous la courbe : moyennes bonus / malus / net des 20 derniers épisodes, répartition en pourcentage des malus par cause, et le barème complet.
- **Importer / Exporter** : JSON compact sans perte des poids (`Float32Array` encodés en base64, format `crossy-rl-f32-b64`). L'import accepte aussi l'ancien format à tableaux de nombres. Un import dont le nom existe déjà est renommé `nom-2` pour ne rien écraser.

#### Barème des récompenses (bonus et malus)

Défini dans `REWARD_RULES` (`src/game.js`). À chaque pas, la récompense reçue par l'agent est la somme exacte de ces termes :

| Composante | Valeur | Rôle |
| --- | --- | --- |
| Nouvelle ligne record atteinte (bonus) | `+1` par case | Récompense l'avancée vers l'avant |
| Coût de temps (chaque pas) | `-0.015` | Pénalise la perte de temps et l'immobilisme prolongé |
| Attendre (action `Attendre`) | `-0.03` en plus | Avec le coût de temps, attendre coûte `-0.045` au total |
| Reculer (action `Bas`) | `-0.1` en plus | Avec le coût de temps, reculer coûte `-0.115` au total |
| Mort | `-3` | Voiture, train, noyade, sortie latérale de l'écran ou rattrapé par la poursuite |

Le DQN maximise la somme **actualisée** de ces récompenses (`γ = 0.99`), et non la seule distance parcourue.

#### Hyperparamètres DQN (`src/dqn.js`)

- Réseau MLP `652 → …couches cachées… → 5` (ReLU sur les couches cachées, sortie linéaire), dont les couches cachées sont choisies à la création du modèle vierge. Par défaut `652 → 64 → 48 → 5` (45 157 poids et biais, ~180 Ko). Un modèle chargé depuis l'étape 1 conserve l'architecture avec laquelle il a été créé.
- Double DQN, cible douce (`tau = 0.01`), optimiseur Adam (`learningRate = 0.001`), perte Huber.
- Replay buffer de 40 000 transitions (`minReplay = 1 000` avant la première mise à jour de poids).
- Mise à jour du réseau **1 pas sur 3** (`trainFrequency = 3`), batch de **16** transitions.
- Exploration ε-greedy : `ε` décroît linéairement de `1.0` à `0.04` sur **35 000 steps** (environ 2 min 55 à 200 steps/s, ou 23 s à 1 500 steps/s).
- 1 step = 1 décision du poulet : la cadence réelle en secondes ne change pas la quantité apprise par step, seulement la durée d'attente.

### 2. Jeu

- **Qui joue ?** (en haut du panneau) : **Mode manuel (clavier)** (flèches / ZQSD / WASD, Espace pour attendre, `R` pour recommencer), un **modèle enregistré**, **l'agent de démonstration** (heuristique) ou la **session d'entraînement actuelle** (copie isolée évaluée en greedy `ε = 0`).
- **Interrupteur Auto** (activé par défaut) :
  - **Activé** : après une mort du modèle (ou de l'heuristique / session), la partie se relance automatiquement après 1 s.
  - **Désactivé** : l'écran de fin de partie reste affiché avec le bouton **« Try again »** ; il faut cliquer dessus (ou sur « Nouvelle partie ») pour relancer le modèle.
  - En mode manuel, l'humain garde toujours la main (pas de relance forcée ; bouton « Rejouer »).
- **Curseur de cadence de jeu** (2 à 100 steps/s, 10 par défaut) : règle la vitesse d'exécution des parties sur la page Jeu, indépendamment de la cadence d'entraînement. Utile pour observer les décisions au ralenti ou accélérer une évaluation.

### 3. Modèles

- **Tableau** de tous les modèles enregistrés (architecture `652→…→5`, steps, épisodes, record, moyenne 20, distance cumulée, `ε`, date de sauvegarde) avec filtre par nom, mise à jour en place et actions **Entraîner** (affiche directement le plateau), **Jouer** et **Corbeille**.
- **Comparaison** : cochez les modèles à comparer (tous cochés par défaut) pour obtenir un tableau comparatif (meilleure valeur mise en avant sur chaque métrique) et un graphique commutable entre **Courbes** (moyennes mobiles sur 20) et **Barres** (records et moyennes).
- **Corbeille** : les modèles supprimés y sont déplacés et restent récupérables via **Restaurer** (en cas d'homonyme, restauration sous `nom-2`). Suppression définitive et vidage de la corbeille protégés par confirmation en deux clics.

## Stockage des modèles

Les modèles sont stockés dans **IndexedDB** (`crossy-rl-db`, magasins `models` et `trash`) avec les poids en `Float32Array` binaires et le tableau `policy.dims` qui décrit exactement les dimensions de chaque couche (l'architecture personnalisée est donc préservée au rechargement comme à l'export JSON). Un cache mémoire offre une lecture synchrone ; les écritures sont persistées en arrière-plan et vidées à la fermeture.

- À la première ouverture, les modèles présents dans l'ancienne clé `localStorage` `crossy-rl-models-v1` sont automatiquement migrés vers IndexedDB, puis cette clé est supprimée.
- Si IndexedDB est indisponible, un secours automatique utilise `localStorage` en base64 compact, puis la mémoire vive en dernier recours.
- Les historiques sauvegardés par modèle sont limités aux 120 derniers épisodes (`scoreHistory` et `rewardHistory`).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure des quatre pages (Accueil, Entraînement, Jeu, Modèles) et de l'étape 1 (choix du modèle et concepteur de couches) |
| `styles.css` | Styles sombres sobres (rayon 4 px, sans dégradé, monospace pour les chiffres) |
| `src/game.js` | Simulation Crossy Road : lignes herbe/route/eau/rail, trafic, bûches, trains, poursuite, observation (652 floats) et barème `REWARD_RULES` |
| `src/renderer.js` | Rendu Canvas voxel isométrique 3D procédural (projection oblique, faces ombrées, ombres, particules) |
| `src/palette.js` | Couleurs calibrées sur les textures du clone MIT `Expo-Crossy-Road` |
| `src/dqn.js` | MLP à profondeur variable, bornes et validation d'architecture (`ARCH_LIMITS`, `normalizeHiddenSizes`, `countParameters`), optimiseur Adam, replay buffer compact et Double DQN (JS pur) |
| `src/agents.js` | Interface d'extension `window.CrossyAI` et agent heuristique de démonstration |
| `src/storage.js` | Persistance IndexedDB, migration depuis `localStorage`, corbeille, export/import base64, secours localStorage |
| `src/rng.js` | Générateur pseudo-aléatoire déterministe à graine |
| `src/app.js` | Navigation entre les quatre pages, étape 1 avant le plateau, concepteur d'architecture, boucles d'entraînement et de jeu, courbes, auto-sauvegarde |
| `tests/core.test.mjs` | Tests unitaires sans dépendance (`node:test`) sur les récompenses, le DQN multi-architectures, sa persistance et l'agent de démo |
| `server.js` | Serveur statique local sans dépendance (port `PORT` ou 8080) |
| `Makefile` | Cibles `run`, `check` (syntaxe + tests unitaires) et `clean` |

## Assets et crédits

Le dossier `assets/expo_crossy_road/` provient du clone open source MIT [`EvanBacon/Expo-Crossy-Road`](https://github.com/EvanBacon/Expo-Crossy-Road) (licence et notice incluses dans `assets/expo_crossy_road/licenses/`). Il sert de référence de couleurs : le rendu Canvas est entièrement dessiné procéduralement et ne charge aucune texture ni fichier `.obj` à l'exécution.

Pour brancher votre propre stratégie sans modifier le moteur, définissez `window.CrossyAI = { name, selectAction(obs, game), onStep(obs, action, reward, nextObs, done), onReset() }` (`onStep` et `onReset` optionnels) avant le chargement de `src/app.js` (voir `src/agents.js`) : elle apparaît alors automatiquement dans le sélecteur « Qui joue ? » de la page Jeu sous son nom, avec `(window.CrossyAI)`. L’interrupteur **Auto** et le **curseur de cadence** s’appliquent aussi à elle.

Projet éducatif inspiré de la mécanique de Crossy Road, non affilié à Hipster Whale ou KlickTock.
