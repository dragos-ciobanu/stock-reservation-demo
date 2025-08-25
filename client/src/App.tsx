import React, { useEffect, useState } from 'react'
import { getProduct, addToCart, getCart, removeReservation, checkout } from './api'
import { v4 as uuidv4 } from 'uuid'

const PRODUCT_ID = 'p1'

function useCartId() {
  const [cartId] = useState(() => {
    const existing = localStorage.getItem('cartId')
    if (existing) return existing
    const id = uuidv4()
    localStorage.setItem('cartId', id)
    return id
  })
  return cartId
}

function secondsToMMSS(s: number) {
  const m = Math.floor(s / 60).toString().padStart(2, '0')
  const sec = Math.floor(s % 60).toString().padStart(2, '0')
  return `${m}:${sec}`
}

export default function App() {
  const cartId = useCartId()
  const [product, setProduct] = useState<any>(null)
  const [cart, setCart] = useState<any>({ items: [] })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function refresh() {
    const [p, c] = await Promise.all([getProduct(PRODUCT_ID), getCart(cartId)])
    setProduct(p)
    setCart(c)
  }

  useEffect(() => {
    refresh().catch((e) => setError(e.message))
    const t = setInterval(refresh, 2000)
    return () => clearInterval(t)
  }, [])

  async function onAdd() {
    setLoading(true)
    setError(null)
    try {
      await addToCart(cartId, PRODUCT_ID, 1)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function onRemove(resId: string) {
    await removeReservation(cartId, resId)
    await refresh()
  }

  async function onCheckout() {
    setLoading(true)
    setError(null)
    try {
      const result = await checkout(cartId)
      alert('Checkout complete: ' + JSON.stringify(result))
      await refresh()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 720, margin: '40px auto', padding: 16 }}>
      <h1>Stock Reservation Demo</h1>
      {error && <div style={{ background: '#fee', color: '#900', padding: 8, borderRadius: 8, marginBottom: 16 }}>{error}</div>}

      <section style={{ border: '1px solid #ddd', borderRadius: 12, padding: 16, marginBottom: 24 }}>
        <h2 style={{ marginTop: 0 }}>{product?.name ?? '...'}</h2>
        <p>Total stock (remaining): <strong>{product?.totalStock ?? '...'}</strong></p>
        <p>Currently reserved: <strong>{product?.reserved ?? '...'}</strong></p>
        <p>Available to reserve: <strong>{product?.available ?? '...'}</strong></p>
        <button
          onClick={onAdd}
          disabled={!product || product.available <= 0 || loading}
          style={{ padding: '8px 12px', borderRadius: 8 }}
        >
          {product?.available > 0 ? 'Add to cart (reserve 15m)' : 'Out of stock'}
        </button>
      </section>

      <section style={{ border: '1px solid #ddd', borderRadius: 12, padding: 16 }}>
        <h3 style={{ marginTop: 0 }}>Your Cart</h3>
        {cart.items.length === 0 ? (
          <p>No items reserved.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {cart.items.map((it: any) => (
              <li key={it.reservationId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eee' }}>
                <div>
                  <div><strong>{it.productName}</strong> × {it.quantity}</div>
                  <div style={{ fontSize: 12, color: '#666' }}>
                    State: {it.state} {it.state === 'reserved' && <>• Expires in {secondsToMMSS(it.secondsRemaining)}</>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {it.state === 'reserved' && (
                    <button onClick={() => onRemove(it.reservationId)} style={{ padding: '6px 10px', borderRadius: 8 }}>Remove</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div style={{ marginTop: 12 }}>
          <button onClick={onCheckout} disabled={cart.items.length === 0 || loading} style={{ padding: '8px 12px', borderRadius: 8 }}>
            Checkout
          </button>
        </div>
      </section>

      <footer style={{ marginTop: 24, fontSize: 12, color: '#666' }}>
        Cart ID: <code>{cartId}</code>
      </footer>
    </div>
  )
}
