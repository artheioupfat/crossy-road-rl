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

## Vérifie la syntaxe des fichiers JS
check:
	@for f in server.js src/*.js; do node --check "$$f" || exit 1; done
	@echo "Syntaxe JS OK"

clean:
	@rm -f crossy-rl-*.json
	@echo "Fichiers exportés nettoyés"
