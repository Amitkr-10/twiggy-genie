const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'

export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('twiggy_token')

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const err = new Error(data.error || `Request failed: ${response.status}`)
    err.status = response.status
    err.data = data
    throw err
  }

  return data
}

export async function login(email, password) {
  const data = await apiRequest('/api/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })

  localStorage.setItem('twiggy_token', data.token)
  return data
}

export function logout() {
  localStorage.removeItem('twiggy_token')
}

export async function getProfile() {
  return apiRequest('/api/profile')
}

export async function getRestaurants(city) {
  const query = city ? `?city=${encodeURIComponent(city)}` : ''
  return apiRequest(`/api/restaurants${query}`)
}

export async function getMenu(restaurantId) {
  return apiRequest(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`)
}

export async function addToCart(dishId, quantity = 1) {
  return apiRequest('/api/cart/items', {
    method: 'POST',
    body: JSON.stringify({
      dishId,
      quantity,
    }),
  })
}

export async function getCart() {
  return apiRequest('/api/cart')
}

export async function updateCartItem(itemId, quantity) {
  return apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  })
}

export async function removeCartItem(itemId) {
  return apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  })
}

export async function clearCart() {
  return apiRequest('/api/cart', {
    method: 'DELETE',
  })
}

export async function previewOrder(options = {}) {
  return apiRequest('/api/orders/preview', {
    method: 'POST',
    body: JSON.stringify(options),
  })
}

export async function placeOrder(confirmationId) {
  return apiRequest('/api/orders', {
    method: 'POST',
    body: JSON.stringify({ confirmationId }),
  })
}

export async function getOrders() {
  return apiRequest('/api/orders')
}

export async function cancelOrder(orderId) {
  return apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export async function sendAgentMessage(message) {
  return apiRequest('/api/agent/chat', {
    method: 'POST',
    body: JSON.stringify({ message }),
  })
}

export async function resetAgentChat() {
  return apiRequest('/api/agent/reset', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
