import express from "express";
import cors from "cors";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";

const app = express();
app.use(express.json());
app.use(cors());

type Product = {
  id: string;
  name: string;
  totalStock: number;
};

type ReservationState = "reserved" | "expired" | "checkedout" | "released";

type Reservation = {
  id: string;
  cartId: string;
  productId: string;
  quantity: number;
  createdAt: number;
  expiresAt: number;
  state: ReservationState;
  timeoutHandle?: NodeJS.Timeout;
};

class Store {
  products = new Map<string, Product>();
  reservations = new Map<string, Reservation>();
  cartIndex = new Map<string, Set<string>>();
}

const store = new Store();

const PRODUCT_ID = "p1";
store.products.set(PRODUCT_ID, { id: PRODUCT_ID, name: "Limited Edition Product", totalStock: 5 });

class Mutex {
  private locked = false;
  private queue: Array<() => void> = [];
  async runExclusive<T>(fn: () => T | Promise<T>): Promise<T> {
    await new Promise<void>((resolve) => {
      if (!this.locked) {
        this.locked = true;
        resolve();
      } else {
        this.queue.push(resolve);
      }
    });
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.locked = false;
    }
  }
}

const productLocks = new Map<string, Mutex>();
const getLock = (pid: string) => {
  if (!productLocks.has(pid)) productLocks.set(pid, new Mutex());
  return productLocks.get(pid)!;
};


const RESERVATION_MINUTES = 15;
const reservationDurationMs = RESERVATION_MINUTES * 60 * 1000;

function cleanExpired() {
  const now = Date.now();
  for (const res of store.reservations.values()) {
    if (res.state === "reserved" && res.expiresAt <= now) {
      res.state = "expired";
      if (res.timeoutHandle) clearTimeout(res.timeoutHandle);
      res.timeoutHandle = undefined;
    }
  }
}
setInterval(cleanExpired, 30_000);

function getActiveReservedQuantity(productId: string): number {
  let sum: number = 0;
  for (const r of store.reservations.values()) {
    if (r.productId === productId && r.state === "reserved" && r.expiresAt > Date.now()) {
      sum += r.quantity;
    }
  }
  return sum;
}

function getAvailableStock(productId: string): number {
  const p: Product | undefined = store.products.get(productId);
  if (!p) return 0;
  const reserved: number = getActiveReservedQuantity(productId);
  return Math.max(0, p.totalStock - reserved);
}

function indexCartReservation(cartId: string, reservationId: string) {
  const set = store.cartIndex.get(cartId) ?? new Set<string>();
  set.add(reservationId);
  store.cartIndex.set(cartId, set);
}

function scheduleExpiry(res: Reservation) {
  const delay = Math.max(0, res.expiresAt - Date.now());
  if (res.timeoutHandle) clearTimeout(res.timeoutHandle);
  res.timeoutHandle = setTimeout(() => {
    if (res.state === "reserved") {
      res.state = "expired";
    }
  }, delay);
}

const addToCartSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive().default(1)
});

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.get("/api/products/:id", (req, res) => {
  const id = req.params.id;
  const p: Product | undefined = store.products.get(id);
  if (!p)
      return res.status(404).json({ error: "Not found" });
  const availableStock: number = getAvailableStock(id);
  const reservedQuantity: number = getActiveReservedQuantity(id);
  res.json({ ...p, availableStock, reservedQuantity });
});

// Add to cart. Creates a reservation
app.post("/api/cart/:cartId/items", async (req, res) => {
  const cartId = req.params.cartId;
  const parse = addToCartSchema.safeParse(req.body);
  if (!parse.success)
      return res.status(400).json({ error: parse.error.flatten() });
  const { productId, quantity } = parse.data;
  const p: Product | undefined = store.products.get(productId);
  if (!p) return res.status(404).json({ error: "Product not found" });

  const lock: Mutex = getLock(productId);
  try {
    const reservation: Reservation | null = await lock.runExclusive(() => {
      cleanExpired();
      const availableStock: number = getAvailableStock(productId);
      if (quantity > availableStock) {
        return null;
      }
      const now: number = Date.now();
      const resObj: Reservation = {
        id: uuidv4(),
        cartId,
        productId,
        quantity,
        createdAt: now,
        expiresAt: now + reservationDurationMs,
        state: "reserved"
      };
      scheduleExpiry(resObj);
      store.reservations.set(resObj.id, resObj);
      indexCartReservation(cartId, resObj.id);
      return resObj;
    });

    if (!reservation) {
      return res.status(409).json({ error: "Insufficient stock" });
    }
    const secondsRemaining = Math.max(0, Math.floor((reservation.expiresAt - Date.now()) / 1000));
    return res.status(201).json({ reservationId: reservation.id, expiresAt: reservation.expiresAt, secondsRemaining });
  } catch (e) {
    return res.status(500).json({ error: "Reservation failed" });
  }
});

// List cart
app.get("/api/cart/:cartId", (req, res) => {
  const cartId = req.params.cartId;
  const ids: Set<string> = store.cartIndex.get(cartId) ?? new Set<string>();
  const items: Reservation[] = [...ids].map((rid) => store.reservations.get(rid)).filter(Boolean) as Reservation[];
  const payload = items.map((r: Reservation) => {
    const product: Product = store.products.get(r.productId)!;
    const secondsRemaining: number = r.state === "reserved" ? Math.max(0, Math.floor((r.expiresAt - Date.now()) / 1000)) : 0;
    return {
      reservationId: r.id,
      productId: r.productId,
      productName: product.name,
      quantity: r.quantity,
      state: r.state,
      expiresAt: r.expiresAt,
      secondsRemaining
    };
  });
  res.json({ cartId, items: payload });
});

// remove from cart and release reservation
app.delete("/api/cart/:cartId/items/:reservationId", async (req, res) => {
  const { cartId, reservationId } = req.params;
  const reservation: Reservation| undefined = store.reservations.get(reservationId);
  if (!reservation || reservation.cartId !== cartId)
      return res.status(404).json({ error: "Reservation not found" });
  const lock: Mutex = getLock(reservation.productId);
  await lock.runExclusive(() => {
    if (reservation.state === "reserved") {
      reservation.state = "released";
      if (reservation.timeoutHandle) clearTimeout(reservation.timeoutHandle);
      reservation.timeoutHandle = undefined;
    }
  });
  res.status(204).end();
});

// Checkout: permanently remove stock
app.post("/api/cart/:cartId/checkout", async (req, res) => {
  const { cartId } = req.params;
  const ids: string[] = [...(store.cartIndex.get(cartId) ?? new Set<string>())];
  if (ids.length === 0)
      return res.status(400).json({ error: "Cart is empty" });

  // group by product to lock per product
  const byProduct = new Map<string, Reservation[]>();
  for (const rid of ids) {
    const r: Reservation | undefined = store.reservations.get(rid);
    if (!r || r.state !== "reserved" || r.expiresAt <= Date.now()) continue;

    const arr: Reservation[] = byProduct.get(r.productId) ?? [];
    arr.push(r);
    byProduct.set(r.productId, arr);
  }

  const results: Array<{ productId: string; purchased: number }> = [];
  for (const [pid, reservations] of byProduct.entries()) {
    const lock: Mutex = getLock(pid);
    await lock.runExclusive(() => {
      let canBuy = 0;
      for (const r of reservations) canBuy += r.quantity;
      const availableStock = getAvailableStock(pid);
      if (canBuy > availableStock) {
        let remaining = availableStock;
        for (const r of reservations) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, r.quantity);
          if (take > 0) {
            const p = store.products.get(pid)!;
            p.totalStock -= take;
            r.state = "checkedout";
            if (r.timeoutHandle) clearTimeout(r.timeoutHandle);
            r.timeoutHandle = undefined;
            remaining -= take;
          }
        }
        results.push({ productId: pid, purchased: availableStock });
      } else {
        const p: Product = store.products.get(pid)!;
        p.totalStock -= canBuy;
        for (const r of reservations) {
          r.state = "checkedout";
          if (r.timeoutHandle) clearTimeout(r.timeoutHandle);
          r.timeoutHandle = undefined;
        }
        results.push({ productId: pid, purchased: canBuy });
      }
    });
  }

  res.json({ cartId, results });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`API on http://localhost:${PORT}`);
});
