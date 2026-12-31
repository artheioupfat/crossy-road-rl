PORT ?= 8080
URL = http://localhost:$(PORT)

.PHONY: all run check clean

all: run

## Vérifie le JS, lance localhost et ouvre le navigateur automatiquement
run: check
	@echo "Démarrage de Crossy Road RL → $(URL)"
	@node server.js & SERVER_PID=$$!; \
	trap 'echo; echo "Arrêt du serveur."; kill $$SERVER_PID 2>/dev/null || true; exit 0' INT TERM; \
	sleep 1; \
	if command -v open >/dev/null 2>&1; then \
		open "$(URL)" >/dev/null 2>&1; \
	elif command -v xdg-open >/dev/null 2>&1; then \
		xdg-open "$(URL)" >/dev/null 2>&1; \
	else \
		echo "Ouvre $(URL) dans ton navigateur."; \
	fi; \
	echo "Prêt : $(URL) (Ctrl+C pour arrêter)"; \
	wait $$SERVER_PID

## Vérifie la syntaxe JS et exécute les tests unitaires (sans dépendance)
check:
	@for f in server.js src/*.js tests/*.mjs; do node --check "$$f" || exit 1; done
	@node --test --test-reporter=dot tests/*.test.mjs
	@echo "Syntaxe JS OK et tests unitaires OK"

clean:
	@rm -f crossy-rl-*.json
	@echo "Fichiers exportés nettoyés"
