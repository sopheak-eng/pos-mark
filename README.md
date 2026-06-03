# POS Mart

React Vite frontend and Python FastAPI backend for a small mart POS system with barcode scanning.

## Requirements

- Python 3.10+
- Node.js 18+
- npm

## Features

- Scan barcode into the cashier screen with a USB barcode scanner or keyboard input
- Optional camera barcode scanning in the browser
- Product CRUD with barcode, price, stock, and category fields
- Cart, quantity controls, payment amount, and change calculation
- SQLite database stored in `backend/pos_mart.db`
- REST API with OpenAPI docs at `http://localhost:8000/docs`

## Clone Project

```powershell
git clone https://github.com/sopheak-eng/pos-mark.git
cd pos-mark
```

## Run Backend

Open a terminal from the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Backend URL: `http://127.0.0.1:8000`

API docs: `http://127.0.0.1:8000/docs`

## Run Frontend

Open a second terminal from the project root:

```powershell
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:5173`

The frontend uses Vite's `/api` proxy to call the backend at `http://127.0.0.1:8000`.
