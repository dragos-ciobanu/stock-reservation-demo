# Stock Reservation Demo (React + Node/Express, TypeScript)

Implements a minimal e‑commerce product page and cart with a **15‑minute stock reservation** and automatic expiry.

## Stack
- **Frontend:** React 19 + Vite + TypeScript
- **Backend:** Node 22 + Express + TypeScript
- **In‑memory** reservation store with per‑product lock to avoid over‑reservation

## Prerequisite
- **Docker**

## Run locally with Docker
```bash
# Run
make up

#Stop
make down
```
- Frontend: http://localhost:5173
- API: http://localhost:4000

## API
- `GET /api/products/:id` - get product by ID returns body `{ id, name, totalStock, reserved, available }`
- `POST /api/cart/:cartId/items` body `{ productId, quantity }` - reserve product for 15m
- `GET /api/cart/:cartId` - list cart items
- `DELETE /api/cart/:cartId/items/:reservationId` - deletes product reservation
- `POST /api/cart/:cartId/checkout` - removes products from stock