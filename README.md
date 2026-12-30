# Crossy Road RL

Implémentation **100 % navigateur** de Crossy Road en rendu **voxel isométrique 3D**, avec un agent **DQN** (Deep Q-Network) écrit en JS pur : entraînement à grande vitesse, aperçu visuel en direct, modèles enregistrés par nom, puis jeu manuel ou joué par l'IA. Zéro dépendance, zéro build.

## Lancer

```bash
npm start
# puis ouvrir http://localhost:8080
```

(Alternative sans Node : `python3 -m http.server 8080`, puis ouvrir `http://localhost:8080`. Les modules ES nécessitent un serveur HTTP, pas `file://`.)

## Interface

- **▶ Entraîner** : l'agent accumule des centaines de milliers de steps en arrière-plan (DQN + Double DQN + replay buffer + Adam + cible douce + ε-greedy), pendant que le canvas montre en temps réel sa politique actuelle. Le curseur *Steps / frame* règle le débit (plafonné pour garder l'UI fluide).
- **👁 Voir l'IA** : évaluation greedy (ε = 0), sans limite de temps — l'objectif est que l'agent survive indéfiniment.
- **🎮 Jouer** : flèches / ZQSD, Espace pour attendre.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/game.js` | Simulation Crossy Road : lignes herbe/route/eau/rail, trafic infini, bûches, train, poursuite, observation (652 floats) + récompenses |
| `src/renderer.js` | Rendu Canvas **voxel isométrique 3D** (projection oblique, faces ombrées, modèles 3D, ombres, étincelles d'eau, feux, aigle) |
| `src/palette.js` | Couleurs extraites des textures du clone MIT `Expo-Crossy-Road` + ombrage des faces |
| `src/dqn.js` | MLP + Adam + replay buffer compact + Double DQN (JS pur) |
| `src/agents.js` | Interface `window.CrossyAI` + heuristique de démo |
| `src/app.js` | Navigation entre les deux pages, boucle d'entraînement, boucle de jeu, graphiques |
| `server.js` | Serveur statique sans dépendance |

## Assets

Le dossier `assets/expo_crossy_road/` (clone MIT `EvanBacon/Expo-Crossy-Road`, licence et notice incluses) est conservé comme référence de couleurs. Le rendu Canvas est dessiné procéduralement à partir de cette palette ; les UV atlases 3D ne sont pas chargés à l'exécution.

Projet inspiré de la mécanique de Crossy Road, non officiel.
