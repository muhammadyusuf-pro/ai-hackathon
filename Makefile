.PHONY: up down seed dev test

up:
	docker-compose up --build

down:
	docker-compose down

seed:
	cd backend && python -m app.seed

dev:
	@echo "Start backend & frontend locally:"
	@echo "  Terminal 1: cd backend && uvicorn app.main:app --reload --port 8000"
	@echo "  Terminal 2: cd frontend && npm run dev"
	@echo "Or on Windows run: .\\run.ps1"

test:
	cd backend && python test_smoke.py
