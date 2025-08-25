.PHONY = build up down

up:
	docker compose up -d --build

down:
	docker compose down --remove-orphans
