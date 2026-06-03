# POS Mart

React Vite frontend and Python FastAPI backend for a small mart POS system with barcode scanning.

## Features

- Scan barcode into the cashier screen with a USB barcode scanner or keyboard input
- Optional camera barcode scanning in the browser
- Product CRUD with barcode, price, stock, and category fields
- Cart, quantity controls, payment amount, and change calculation
- SQLite database stored in `backend/pos_mart.db`
- REST API with OpenAPI docs at `http://localhost:8000/docs`

## Run Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## Run Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

"# pos-mark" 
