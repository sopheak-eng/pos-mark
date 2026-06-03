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

Open PowerShell from the project root, then go into the backend folder:

```powershell
cd backend
```

Create and activate a virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks the activation script, run this once in the same terminal and try again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

Install the backend dependencies:

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Start the FastAPI server:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Keep this terminal open while using the app.

Backend URL: `http://127.0.0.1:8000`

API docs: `http://127.0.0.1:8000/docs`

Health check: `http://127.0.0.1:8000/health`

After the first setup, you only need to run:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## Run Frontend

Start the backend first, then open a second PowerShell terminal from the project root.

Go into the frontend folder:

```powershell
cd frontend
```

Install the frontend dependencies:

```powershell
npm install
```

Start the Vite development server:

```powershell
npm run dev
```

Frontend URL: `http://localhost:5173`

Keep this terminal open while using the app.

The frontend uses Vite's `/api` proxy to call the backend at `http://127.0.0.1:8000`, so the backend must keep running on port `8000`.

After the first setup, you only need to run:

```powershell
cd frontend
npm run dev
```

### Run On Phone

Make sure the phone and computer are connected to the same Wi-Fi or hotspot.

Keep the backend running on the computer:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open a second PowerShell terminal and find the computer's Wi-Fi IP address:

```powershell
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -like "*Wi-Fi*" }
```

Look for the `IPAddress` value. In this computer's current network, the example IP is:

```text
172.20.10.2
```

Start the frontend so other devices on the network can open it:

```powershell
cd frontend
npm run dev -- --host 0.0.0.0
```

Open this URL on the phone, replacing `YOUR_WIFI_IP` with your computer's Wi-Fi IP:

```text
http://YOUR_WIFI_IP:5173
```

Example:

```text
http://172.20.10.2:5173
```

For camera barcode scanning on the phone, use HTTPS because mobile browsers usually block camera access on normal HTTP network URLs:

```powershell
cd frontend
$env:VITE_HTTPS=1
npm run dev -- --host 0.0.0.0 --port 5174
```

Then open:

```text
https://YOUR_WIFI_IP:5174
```

Example:

```text
https://172.20.10.2:5174
```

The phone browser may show a certificate warning because the development HTTPS certificate is self-signed. Accept the warning only on your own local network.
