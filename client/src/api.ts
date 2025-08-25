const API_URL: string = (globalThis as any).__API_URL__ || 'http://localhost:4000';

export async function getProduct(id: string) {
  const res = await fetch(`${API_URL}/api/products/${id}`);
  if (!res.ok) throw new Error('Failed to fetch product');
  return res.json();
}

export async function addToCart(cartId: string, productId: string, quantity = 1) {
  const res = await fetch(`${API_URL}/api/cart/${cartId}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId, quantity })
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error || 'Add to cart failed');
  }
  return res.json();
}

export async function getCart(cartId: string) {
  const res = await fetch(`${API_URL}/api/cart/${cartId}`);
  if (!res.ok) throw new Error('Failed to fetch cart');
  return res.json();
}

export async function removeReservation(cartId: string, reservationId: string) {
  const res = await fetch(`${API_URL}/api/cart/${cartId}/items/${reservationId}`, {
    method: 'DELETE'
  });
  if (!res.ok && res.status !== 204) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error || 'Failed to remove item');
  }
}

export async function checkout(cartId: string) {
  const res = await fetch(`${API_URL}/api/cart/${cartId}/checkout`, { method: 'POST' });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error || 'Checkout failed');
  }
  return res.json();
}
