# CryptoBot Desk — Bot de Trading Cripto Local

Bot de trading cripto pensado para sesiones locales de **1 a 4 horas**, separado en dos proyectos (`backend/` y `frontend/`) con persistencia en **SQLite**.

## Estructura

- `backend/`: FastAPI + SQLAlchemy (SQLite `trading.db`) + motor asíncrono de trading + indicadores/estrategias + backtester + WebSocket en vivo.
- `frontend/`: React + TypeScript + Vite + TradingView Lightweight Charts para monitorear velas, cambiar de cripto en caliente, editar parámetros, correr backtests y controlar la sesión.

## Cómo levantarlo localmente

### 1. Backend (Terminal 1)

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8420
```

> Al iniciar, crea automáticamente `backend/trading.db` y arranca en modo **PAPER** (simulado con precios reales de Binance sin necesidad de API Keys).

### 2. Frontend (Terminal 2)

```powershell
cd frontend
pnpm dev
```

Abrí `http://localhost:5420` en tu navegador.

## Modo Testnet o Live (Opcional)

Copiá `backend/.env.example` a `backend/.env` y completá `BINANCE_API_KEY` y `BINANCE_API_SECRET` (siempre con permisos de **Withdrawals desactivados**).
