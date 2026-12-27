import { useEffect, useState } from 'react'
import {
  login,
  logout,
  getProfile,
  getRestaurants,
  getMenu,
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem,
  clearCart,
  previewOrder,
  placeOrder,
  getOrders,
  cancelOrder,
  sendAgentMessage,
  resetAgentChat
} from './api'
import {
  HERO_IMAGE,
  CATEGORY_IMAGES,
  buildRestaurantImageMap,
  getDishMedia,
  handleFoodImageError,
  handleDishImageError
} from './foodImages'
import './App.css'

const categories = [
  { name: 'All', subtitle: 'Curated picks', image: HERO_IMAGE },
  { name: 'Biryani', subtitle: 'Aromatic rice', image: CATEGORY_IMAGES.Biryani },
  { name: 'Pizza', subtitle: 'Wood-fired', image: CATEGORY_IMAGES.Pizza },
  { name: 'Burgers', subtitle: 'Brioche & crisp', image: CATEGORY_IMAGES.Burgers },
  { name: 'North Indian', subtitle: 'Rich curries', image: CATEGORY_IMAGES['North Indian'] },
  { name: 'Desserts', subtitle: 'Sweet finishes', image: CATEGORY_IMAGES.Desserts },
]

const toolActivityLabels = {
  search_restaurants: 'Finding restaurants',
  get_menu: 'Checking menus',
  add_to_cart: 'Adding selected dish',
  view_cart: 'Checking your cart',
  preview_order: 'Preparing order preview',
  place_order: 'Placing confirmed order',
  track_order: 'Tracking your order',
  cancel_order: 'Cancelling order'
}

function groupConsecutiveToolCalls(toolCalls = []) {
  return toolCalls.reduce((groups, toolCall) => {
    const tool = String(toolCall.tool || '')
    const status = String(toolCall.status || '').toLowerCase()
    const failed = Boolean(toolCall.isError || toolCall.error || status.includes('fail'))
    const running = status.includes('run') || status.includes('progress')
    const previous = groups[groups.length - 1]

    if (previous?.tool === tool) {
      previous.count += 1
      previous.failed ||= failed
      previous.running ||= running
    } else {
      groups.push({ tool, count: 1, failed, running })
    }
    return groups
  }, [])
}

function App() {
  const [profile, setProfile] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [cuisineFilter, setCuisineFilter] = useState('All')
  const [openOnly, setOpenOnly] = useState(false)
  const [sortBy, setSortBy] = useState('rating')
  const [email, setEmail] = useState('testuser@example.com')
  const [password, setPassword] = useState('')
  const [loggedIn, setLoggedIn] = useState(
    Boolean(localStorage.getItem('twiggy_token'))
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedRestaurant, setSelectedRestaurant] = useState(null)
  const [menu, setMenu] = useState([])
  const [menuLoading, setMenuLoading] = useState(false)
  const [cartCount, setCartCount] = useState(0)
  const [cartItems, setCartItems] = useState([])
  const [cartTotal, setCartTotal] = useState(0)
  const [cartOpen, setCartOpen] = useState(false)
  const [cartLoadingData, setCartLoadingData] = useState(false)
  const [cartMessage, setCartMessage] = useState('')
  const [cartLoading, setCartLoading] = useState('')
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [orderPreview, setOrderPreview] = useState(null)
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [orderLoading, setOrderLoading] = useState(false)
  const [orderSuccess, setOrderSuccess] = useState(null)
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersMessage, setOrdersMessage] = useState('')
  const [genieOpen, setGenieOpen] = useState(false)
  const [genieInput, setGenieInput] = useState('')
  const [genieLoading, setGenieLoading] = useState(false)
  const [genieMessages, setGenieMessages] = useState([
    {
      role: 'assistant',
      text: 'Hi! Tell me what you are craving, your budget, or any dietary/allergen preferences. I will search restaurants through MCP and ask before placing any order.'
    }
  ])
  const [geniePending, setGeniePending] = useState(false)
  const [geniePendingHighValue, setGeniePendingHighValue] = useState(false)
  const [genieConfirmationId, setGenieConfirmationId] = useState('')
  async function handleViewMenu(restaurant) {
  setSelectedRestaurant(restaurant)
  setMenu([])
  setMenuLoading(true)
  setError('')

  try {
    const data = await getMenu(restaurant.id)
    const dishes = Array.isArray(data)
      ? data
      : data.dishes || data.menu || data.value || []

    setMenu(dishes)
  } catch (err) {
    setError(err.message)
  } finally {
     setMenuLoading(false)

  setTimeout(() => {
    document.getElementById('menu-section')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }, 100)
  }
}
async function handleAddToCart(dish) {
  setCartLoading(dish.id)
  setCartMessage('')

  try {
    await addToCart(dish.id, 1)
    await loadCart()
    setCartMessage(`${dish.name} added to cart successfully!`)
  } catch (err) {
    setCartMessage(err.message)
  } finally {
    setCartLoading('')
  }
}

async function loadCart() {
  setCartLoadingData(true)

  try {
    const data = await getCart()

    const items = data.items || []

    setCartItems(items)
    setCartTotal(Number(data.total || 0))

    setCartCount(
      items.reduce(
        (sum, item) => sum + Number(item.quantity || 0),
        0
      )
    )
  } catch (err) {
    setCartMessage(err.message)
  } finally {
    setCartLoadingData(false)
  }
}

async function handleQuantityChange(item, newQuantity) {
  if (newQuantity < 1 || newQuantity > 20) return

  try {
    await updateCartItem(item.id, newQuantity)
    await loadCart()
  } catch (err) {
    setCartMessage(err.message)
  }
}

async function handleRemoveItem(item) {
  try {
    await removeCartItem(item.id)
    setCartMessage(`${item.dish.name} removed from cart`)
    await loadCart()
  } catch (err) {
    setCartMessage(err.message)
  }
}

async function handleCheckout(confirmHighValue = false) {
  setCheckoutLoading(true)
  setCartMessage('')
  setOrderPreview(null)

  try {
    const data = await previewOrder(confirmHighValue ? { confirmHighValue: true } : {})
    setOrderPreview(data)
    setCheckoutOpen(true)
    setCartOpen(false)
  } catch (err) {
    if (err.data?.requiresAdditionalApproval) {
      const ok = window.confirm(
        `This order totals ₹${err.data.total}, which is above ₹2,000. Do you want to proceed to review it?`
      )
      if (ok) {
        await handleCheckout(true)
        return
      }
    }
    setCartMessage(err.message)
  } finally {
    setCheckoutLoading(false)
  }
}

async function handleClearCart() {
  try {
    await clearCart()
    setCartMessage('Cart cleared')
    await loadCart()
  } catch (err) {
    setCartMessage(err.message)
  }
}

async function loadOrders() {
  setOrdersLoading(true)
  setOrdersMessage('')
  try {
    const list = await getOrders()
    setOrders(Array.isArray(list) ? list : [])
  } catch (err) {
    setOrdersMessage(err.message)
  } finally {
    setOrdersLoading(false)
  }
}

async function handleCancelOrder(orderId) {
  setOrdersMessage('')
  try {
    await cancelOrder(orderId)
    setOrdersMessage(`Order ${orderId} cancelled.`)
    await loadOrders()
  } catch (err) {
    setOrdersMessage(err.message)
  }
}

async function handleGenieSend(customText) {
  const text = (customText ?? genieInput).trim()
  if (!text || genieLoading) return

  setGenieInput('')
  setGenieMessages((prev) => [...prev, { role: 'user', text }])
  setGenieLoading(true)

  try {
    const res = await sendAgentMessage(text)
    setGenieMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        text: res.reply,
        toolCalls: res.toolCalls || [],
        orderPreview: res.orderPreview || res.preview || (res.toolCalls || []).find((call) => call.tool === 'preview_order')?.result,
        order: res.order,
        securityFlags: res.securityFlags || [],
        mode: res.mode
      }
    ])
    setGeniePending(Boolean(res.pendingConfirmationId))
    setGeniePendingHighValue(Boolean(res.pendingHighValue))
    setGenieConfirmationId(typeof res.pendingConfirmationId === 'string' ? res.pendingConfirmationId : '')
    await loadCart()
    if (res.order) {
      await loadOrders()
    }
  } catch (err) {
    setGenieMessages((prev) => [
      ...prev,
      { role: 'assistant', kind: 'error', text: `Error: ${err.message}` }
    ])
  } finally {
    setGenieLoading(false)
  }
}

function handleLogout() {
  resetAgentChat().catch(() => {})
  logout()
  setLoggedIn(false)
  setProfile(null)
  setRestaurants([])
  setSelectedRestaurant(null)
  setMenu([])
  setCuisineFilter('All')
  setOpenOnly(false)
  setSortBy('rating')
  setCartItems([])
  setCartCount(0)
  setCartTotal(0)
  setCartMessage('')
  setCartOpen(false)
  setCheckoutOpen(false)
  setOrderPreview(null)
  setOrderSuccess(null)
  setOrders([])
  setOrdersOpen(false)
  setOrdersMessage('')
  setGenieOpen(false)
  setGeniePending(false)
  setGeniePendingHighValue(false)
  setGenieConfirmationId('')
  setGenieMessages([
    {
      role: 'assistant',
      text: 'Hi! Tell me what you are craving, your budget, or any dietary/allergen preferences. I will search restaurants through MCP and ask before placing any order.'
    }
  ])
}

async function handlePlaceOrder() {
  if (!orderPreview?.confirmationId) return

  setOrderLoading(true)

  try {
    const order = await placeOrder(orderPreview.confirmationId)

    setOrderSuccess(order)
    setCheckoutOpen(false)
    await loadCart()
  } catch (err) {
    setCartMessage(err.message)
    setCheckoutOpen(false)
  } finally {
    setOrderLoading(false)
  }
}




  async function loadRestaurants(userCity) {
    setLoading(true)
    setError('')

    try {
      const data = await getRestaurants(userCity)
      const list = Array.isArray(data) ? data : data.value || data.restaurants || []
      setRestaurants(list)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogin(event) {
    event.preventDefault()
    setLoading(true)
    setError('')

    try {
      await login(email, password)
      setLoggedIn(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!loggedIn) return
    let cancelled = false

    async function initSession() {
      try {
        const me = await getProfile()
        if (cancelled) return
        setProfile(me)
        await Promise.all([loadRestaurants(me.city), loadCart()])
      } catch (err) {
        if (cancelled) return
        if (err.status === 401) {
          handleLogout()
        } else {
          setError(err.message)
        }
      }
    }

    initSession()
    return () => {
      cancelled = true
    }
  }, [loggedIn])

  const availableCuisines = [
    'All',
    ...Array.from(
      new Set(restaurants.map((r) => r.cuisine).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b)),
  ]

  const filteredRestaurants = restaurants
    .filter((restaurant) => {
      const matchesSearch =
        `${restaurant.name} ${restaurant.cuisine}`
          .toLowerCase()
          .includes(search.toLowerCase())

      const matchesCategory =
        category === 'All' ||
        restaurant.cuisine.toLowerCase().includes(category.toLowerCase())

      const matchesCuisine =
        cuisineFilter === 'All' ||
        restaurant.cuisine.toLowerCase() === cuisineFilter.toLowerCase()

      const matchesOpen = !openOnly || Boolean(restaurant.isOpen)

      return matchesSearch && matchesCategory && matchesCuisine && matchesOpen
    })
    .sort((a, b) => {
      if (sortBy === 'eta') {
        const etaA = a.travelMinutes ?? Number.POSITIVE_INFINITY
        const etaB = b.travelMinutes ?? Number.POSITIVE_INFINITY
        return etaA - etaB || Number(b.rating || 0) - Number(a.rating || 0)
      }
      if (sortBy === 'price_asc') {
        return Number(a.priceBand || 2) - Number(b.priceBand || 2) || Number(b.rating || 0) - Number(a.rating || 0)
      }
      if (sortBy === 'price_desc') {
        return Number(b.priceBand || 2) - Number(a.priceBand || 2) || Number(b.rating || 0) - Number(a.rating || 0)
      }
      if (sortBy === 'name') {
        return String(a.name || '').localeCompare(String(b.name || ''))
      }
      // Default: open first, then highest rated
      return Number(Boolean(b.isOpen)) - Number(Boolean(a.isOpen)) || Number(b.rating || 0) - Number(a.rating || 0)
    })

  const restaurantImages = buildRestaurantImageMap(filteredRestaurants)
  const hasActiveFilters = Boolean(search.trim()) || category !== 'All' || cuisineFilter !== 'All' || openOnly || sortBy !== 'rating'

  if (!loggedIn) {
    return (
      <div className="login-page">
        <form className="login-card" onSubmit={handleLogin}>
          <a className="brand" href="#">✳ twiggy<span>genie</span></a>
          <h1>Welcome back!</h1>
          <p>Sign in to discover your next favourite meal.</p>

          <label>Email address</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <p className="error-message">{error}</p>}

          <button className="login-submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in →'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <a className="brand" href="#home" aria-label="Twiggy Genie home">
              <span className="brand-mark" aria-hidden="true">✳</span>
              <span className="brand-word">twiggy<span className="brand-accent">genie</span></span>
            </a>

            <div className="location-pill">
              <span className="location-pin" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </span>
              <div className="location-text">
                <small>Delivering to</small>
                <strong>{profile?.city || 'Loading...'}, India</strong>
              </div>
            </div>
          </div>

          <nav className="nav-links" aria-label="Primary navigation">
            <a className="nav-link active" href="#home">Discover</a>
            <a className="nav-link" href="#restaurants">Restaurants</a>
            <button className="nav-link nav-link-button" onClick={() => setGenieOpen(true)}>
              <span className="nav-sparkle" aria-hidden="true">✦</span> Genie AI
            </button>
            <button
              className="nav-link nav-link-button"
              onClick={async () => {
                setOrdersOpen(true)
                await loadOrders()
              }}
            >
              Orders
            </button>
          </nav>

          <div className="navbar-actions">
            <button className="logout-button" onClick={handleLogout}>
              Logout
            </button>
            <button
              className="cart-button"
              onClick={async () => {
                setCartOpen(true)
                await loadCart()
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              <span>Cart</span>
              <span className="cart-badge">{cartCount}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="home" className="page-main">
        <section className="hero-shell">
          <div className="hero">
            <div className="hero-content">
              <div className="hero-eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                YOUR AI FOOD COMPANION
              </div>
              <h1 className="hero-title">
                Good food.<br />
                <span>Great decisions.</span>
              </h1>
              <p className="hero-subtitle">
                Tell Genie what you&apos;re craving, your budget, or allergies.
                Explore real kitchens nearby and order with calm confidence.
              </p>

              <form
                className="search-box"
                onSubmit={(e) => {
                  e.preventDefault()
                  document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' })
                }}
              >
                <span className="search-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                </span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search biryani, dosa, North Indian, restaurants..."
                  aria-label="Search restaurants or cuisines"
                />
                <button type="submit" className="explore-btn">
                  Explore <span aria-hidden="true">→</span>
                </button>
              </form>

              <div className="hero-trust-row">
                <span><strong>✓</strong> Diet &amp; allergen safe</span>
                <span><strong>✓</strong> MCP verified tools</span>
                <span><strong>✓</strong> Confirms before ordering</span>
              </div>
            </div>

            <div className="hero-visual">
              <div className="hero-halo" aria-hidden="true" />
              <div className="hero-photo-frame">
                <img
                  src={HERO_IMAGE}
                  alt="Warm bowl of aromatic saffron biryani garnished with herbs"
                  className="hero-photo"
                  onError={(e) => {
                    e.currentTarget.style.opacity = '0'
                  }}
                />
              </div>

              <div className="floating-card floating-top">
                <span className="floating-icon">✦</span>
                <div>
                  <strong>Genie AI Ready</strong>
                  <small>Smart menu discovery</small>
                </div>
              </div>

              <div className="floating-card floating-bottom">
                <span className="floating-rating">★ 4.8</span>
                <div>
                  <strong>{restaurants.length || 'Live'} kitchens</strong>
                  <small>in {profile?.city || 'your city'}</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="categories-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">WHAT ARE YOU CRAVING?</span>
              <h2>Explore categories</h2>
            </div>
            {category !== 'All' && (
              <button className="clear-filter-btn" onClick={() => setCategory('All')}>
                Show all cuisines
              </button>
            )}
          </div>

          <div className="category-grid">
            {categories.map((item) => {
              const isSelected = category === item.name
              return (
                <button
                  key={item.name}
                  className={`category-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setCategory(item.name)}
                >
                  <div className="category-image-wrap">
                    <img
                      src={item.image}
                      alt={item.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.opacity = '0'
                      }}
                    />
                    <div className="category-scrim" aria-hidden="true" />
                  </div>
                  <div className="category-body">
                    <strong>{item.name}</strong>
                    <small>{item.subtitle}</small>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        <section className="restaurants-section" id="restaurants">
          <div className="section-heading discovery-heading">
            <div>
              <span className="eyebrow">CURATED FOR YOUR CITY</span>
              <h2>Restaurants near you</h2>
              <p className="section-subtitle">
                Discover kitchens and flavours worth exploring.
              </p>
            </div>
            <div className="restaurants-meta-pill">
              <span className="live-dot" aria-hidden="true" />
              {profile?.city || 'City'} · {filteredRestaurants.length} of {restaurants.length} kitchens
            </div>
          </div>

          <div className="discovery-toolbar" role="region" aria-label="Filter and sort restaurants">
            <div className="toolbar-group">
              <label className="toolbar-field">
                <span>Cuisine</span>
                <select
                  value={cuisineFilter}
                  onChange={(e) => setCuisineFilter(e.target.value)}
                >
                  {availableCuisines.map((c) => (
                    <option key={c} value={c}>
                      {c === 'All' ? 'All cuisines' : c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="toolbar-field">
                <span>Sort by</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="rating">Highest rated</option>
                  <option value="eta">Fastest ETA</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="name">Name (A–Z)</option>
                </select>
              </label>
            </div>

            <div className="toolbar-actions">
              <button
                type="button"
                className={`availability-toggle ${openOnly ? 'active' : ''}`}
                aria-pressed={openOnly}
                onClick={() => setOpenOnly((prev) => !prev)}
              >
                <span className="toggle-dot" aria-hidden="true" />
                Open now only
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="clear-filter-btn"
                  onClick={() => {
                    setSearch('')
                    setCategory('All')
                    setCuisineFilter('All')
                    setOpenOnly(false)
                    setSortBy('rating')
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {loading && (
            <div className="state-card">
              <p className="empty-state">Curating open kitchens in {profile?.city || 'your city'}...</p>
            </div>
          )}
          {error && <p className="error-message">{error}</p>}

          {!loading && !error && (
            <div className="restaurant-grid">
              {filteredRestaurants.map((restaurant) => (
                <article
                  className={`restaurant-card ${restaurant.isOpen ? '' : 'is-closed'}`}
                  key={restaurant.id}
                >
                  <div className="restaurant-image">
                    <img
                      src={restaurantImages.get(restaurant.id)}
                      alt={`Illustrative food photo representing ${restaurant.cuisine}`}
                      loading="lazy"
                      onError={handleFoodImageError}
                    />
                    <div className="restaurant-image-overlay" aria-hidden="true" />
                    <span className={`status-pill ${restaurant.isOpen ? 'open' : 'closed'}`}>
                      <i aria-hidden="true" />
                      {restaurant.isOpen ? 'Open' : 'Closed'}
                    </span>
                    <span className="rating-pill" aria-label={`Rated ${Number(restaurant.rating || 0).toFixed(1)} out of 5`}>
                      <span className="rating-star" aria-hidden="true">★</span>
                      {Number(restaurant.rating || 0).toFixed(1)}
                    </span>
                  </div>

                  <div className="restaurant-info">
                    <div className="restaurant-title-row">
                      <h3>{restaurant.name}</h3>
                      <span className="price-band" title={`Price band ${restaurant.priceBand || 2} of 4`}>
                        {'₹'.repeat(Math.min(Math.max(restaurant.priceBand || 2, 1), 4))}
                      </span>
                    </div>

                    <div className="cuisine-row">
                      <span className="cuisine-chip">{restaurant.cuisine}</span>
                      {restaurant.travelMinutes ? (
                        <span className="eta-chip">~{restaurant.travelMinutes} min</span>
                      ) : null}
                    </div>

                    <div className="restaurant-meta">
                      <span className="hours-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                        {restaurant.openHours}
                      </span>
                      <span className="eta-sub">
                        {restaurant.travelMinutes ? 'Est. travel' : 'Hours listed'}
                      </span>
                    </div>

                    <button
                      className="menu-button"
                      disabled={!restaurant.isOpen}
                      onClick={() => handleViewMenu(restaurant)}
                    >
                      {restaurant.isOpen ? 'View Menu →' : 'Currently Closed'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {!loading && !error && filteredRestaurants.length === 0 && (
            <div className="state-card">
              <p className="empty-state">No matching restaurants found for your current filters.</p>
              <button
                className="clear-filter-btn"
                onClick={() => {
                  setSearch('')
                  setCategory('All')
                  setCuisineFilter('All')
                  setOpenOnly(false)
                  setSortBy('rating')
                }}
              >
                Reset search &amp; filters
              </button>
            </div>
          )}

          {selectedRestaurant && (
            <section className="menu-section" id="menu-section">
              {cartMessage && (
                <p className="cart-message" role="status">
                  {cartMessage}
                </p>
              )}
              <div className="section-heading menu-heading">
                <div>
                  <span className="eyebrow">
                    {selectedRestaurant.cuisine} · {selectedRestaurant.openHours}
                  </span>
                  <h2>{selectedRestaurant.name}</h2>
                  <p className="menu-disclaimer">
                    Photos are illustrative; diet and allergen safety badges are enforced from backend dish metadata.
                  </p>
                </div>

                <button
                  className="menu-button back-button"
                  onClick={() => setSelectedRestaurant(null)}
                >
                  ← Back to restaurants
                </button>
              </div>

              {menuLoading && <p className="empty-state">Loading menu...</p>}

              {!menuLoading && menu.length === 0 && (
                <p className="empty-state">No dishes found for this restaurant.</p>
              )}

              {!menuLoading && (
                <div className="restaurant-grid menu-grid">
                  {menu.map((dish) => {
                    const vegType = String(dish.vegType || '').toLowerCase()
                    const isBlocked = dish.safeForUser === false
                    const vegClass = vegType === 'veg' ? 'veg' : vegType === 'egg' ? 'egg' : 'nonveg'
                    const vegLabel = vegType === 'veg' ? 'Veg' : vegType === 'egg' ? 'Egg' : 'Non-veg'
                    const dishMedia = getDishMedia(dish)

                    return (
                      <article
                        className={`restaurant-card dish-card ${isBlocked ? 'is-unsafe' : ''}`}
                        key={dish.id}
                      >
                        <div className="restaurant-image dish-image">
                          <img
                            src={dishMedia.src}
                            alt={dishMedia.isPlaceholder ? `${dish.name} (no photo available)` : dish.name}
                            loading="lazy"
                            onError={(e) => handleDishImageError(e, dishMedia)}
                          />
                          <div className="restaurant-image-overlay" aria-hidden="true" />
                          <div className="dish-badge-stack">
                            <span className={`diet-badge ${vegClass}`}>
                              <i className="diet-dot" aria-hidden="true" />
                              {vegLabel}
                            </span>
                            {dish.jainFriendly && (
                              <span className="diet-badge jain">Jain</span>
                            )}
                          </div>
                          {dish.rating !== undefined && (
                            <span className="rating-pill">
                              <span className="rating-star" aria-hidden="true">★</span>
                              {Number(dish.rating).toFixed(1)}
                            </span>
                          )}
                        </div>

                        <div className="restaurant-info">
                          <div className="dish-title-row">
                            <h3>{dish.name}</h3>
                            <strong className="dish-price">₹{dish.price}</strong>
                          </div>

                          <div className="dish-meta-row">
                            <span className="prep-chip">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                              </svg>
                              {dish.etaMinutes ? `~${dish.etaMinutes} min ETA` : `${dish.prepMinutes} min prep`}
                            </span>
                            <span className="prep-sub">
                              Prep: {dish.prepMinutes} min
                            </span>
                          </div>

                          <div className="allergen-row">
                            {dish.allergens?.length ? (
                              dish.allergens.map((allergen) => (
                                <span className="allergen-chip" key={allergen}>
                                  {allergen}
                                </span>
                              ))
                            ) : (
                              <span className="allergen-chip safe">No listed allergens</span>
                            )}
                          </div>

                          {isBlocked && (
                            <div className="safety-warning-box" role="alert">
                              <span aria-hidden="true">⚠</span>
                              <span>{dish.restrictionReason}</span>
                            </div>
                          )}

                          <button
                            className={`menu-button ${isBlocked ? 'blocked-button' : ''}`}
                            disabled={cartLoading === dish.id || isBlocked}
                            onClick={() => handleAddToCart(dish)}
                          >
                            {isBlocked
                              ? 'Blocked by profile'
                              : cartLoading === dish.id
                                ? 'Adding...'
                                : 'Add to Cart'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          )}
        </section>

        <section className="genie-banner" id="about">
          <div className="genie-banner-glow" aria-hidden="true" />
          <div className="genie-banner-copy">
            <span className="eyebrow eyebrow-light">✦ MEET YOUR FOOD GENIE</span>
            <h2>Not sure what to eat tonight?</h2>
            <p>
              Describe a craving, budget, or allergy in plain English.
              Genie searches live menus via MCP and always asks before placing an order.
            </p>
            <div className="genie-banner-actions">
              <button className="genie-cta" onClick={() => setGenieOpen(true)}>
                Talk to Genie <span aria-hidden="true">→</span>
              </button>
              <span className="genie-cta-note">No automatic ordering · Ever.</span>
            </div>
          </div>

          <div className="genie-highlights" aria-label="Genie safety highlights">
            <div className="genie-highlight-card">
              <span>🛡️</span>
              <div>
                <strong>Allergy &amp; diet safe</strong>
                <small>Veg, Jain &amp; allergen checks enforced server-side</small>
              </div>
            </div>
            <div className="genie-highlight-card">
              <span>⏱️</span>
              <div>
                <strong>5-minute preview lock</strong>
                <small>Single-use confirmation before any order executes</small>
              </div>
            </div>
            <div className="genie-highlight-card">
              <span>✨</span>
              <div>
                <strong>Powered by MCP</strong>
                <small>8 verified tools with prompt-injection defense</small>
              </div>
            </div>
          </div>
        </section>
      </main>

{checkoutOpen && orderPreview && (
  <div className="checkout-overlay">
    <div className="checkout-card">
      <div className="checkout-header">
        <div><span className="checkout-kicker">FINAL REVIEW</span><h2>Review your order</h2></div>
        <button aria-label="Close checkout" onClick={() => setCheckoutOpen(false)}>
          ✕
        </button>
      </div>

      <p className="checkout-subtitle">
        Please review your items before confirming.
      </p>

      {orderPreview.restaurant?.name && <div className="checkout-restaurant"><span>From</span><strong>{orderPreview.restaurant.name}</strong></div>}

      <div className="checkout-items">
        {orderPreview.items.map((item) => (
          <div className="checkout-item" key={item.dishId}>
            <div>
              <h3>{item.name}</h3>
              <p>Quantity: {item.quantity}</p>
            </div>
            <strong>
              ₹{item.unitPrice * item.quantity}
            </strong>
          </div>
        ))}
      </div>

      <div className="checkout-breakdown">
        {orderPreview.subtotal !== undefined && <div><span>Item subtotal</span><strong>₹{orderPreview.subtotal}</strong></div>}
        {(orderPreview.charges || []).map((charge, index) => <div key={`${charge.name || charge.label || 'charge'}-${index}`}><span>{charge.name || charge.label}</span><strong>₹{charge.amount}</strong></div>)}
        <div className="checkout-total">
          <span>Payable total</span>
          <strong>₹{orderPreview.total}</strong>
        </div>
      </div>

      {orderPreview.etaMinutes && <p className="checkout-eta">Estimated delivery <strong>~{orderPreview.etaMinutes} min</strong></p>}
      {orderPreview.expiresAt && <p className="checkout-expiry">Confirmation valid until <strong>{new Date(orderPreview.expiresAt).toLocaleTimeString()}</strong></p>}

      <p className="checkout-warning">
        Please check your order carefully. Your confirmation expires in 5 minutes.
      </p>

      <button
        className="checkout-confirm-button"
        onClick={handlePlaceOrder}
        disabled={orderLoading || !orderPreview.confirmationId}
      >
        {orderLoading ? 'Placing Order...' : 'Confirm & Place Order →'}
      </button>

      <button
        className="checkout-back-button"
        onClick={() => {
          setCheckoutOpen(false)
          setCartOpen(true)
        }}
      >
        ← Back to Cart
      </button>
    </div>
  </div>
)}

{orderSuccess && (
  <div className="checkout-overlay">
    <div className="checkout-card success-card">

      <div className="success-icon">✓</div>

      <h2>Order Placed Successfully!</h2>

      <p className="success-subtitle">
        Your order has been confirmed. Get ready for delicious food!
      </p>

      <div className="success-details">
        <div>
          <span>Order ID</span>
          <strong>{orderSuccess.id}</strong>
        </div>

        <div>
          <span>Restaurant</span>
          <strong>{orderSuccess.restaurant?.name || 'Restaurant'}</strong>
        </div>

        <div>
          <span>Order Total</span>
          <strong>₹{orderSuccess.total}</strong>
        </div>

        <div>
          <span>Status</span>
          <strong>{orderSuccess.status}</strong>
        </div>
      </div>

      {orderSuccess.etaMinutes && <p className="checkout-eta">Estimated delivery <strong>~{orderSuccess.etaMinutes} min</strong></p>}

      <button
        className="checkout-confirm-button"
        onClick={() => {
          setOrderSuccess(null)
          setCartOpen(false)
          setOrdersOpen(true)
          loadOrders()
        }}
      >
        View My Orders
      </button>

    </div>
  </div>
)}


{cartOpen && (
  <div className="cart-overlay" onClick={() => setCartOpen(false)}>
    <div className="cart-drawer" onClick={(e) => e.stopPropagation()}>
      <div className="cart-header">
        <h2>Your Cart 🛒</h2>
        <button onClick={() => setCartOpen(false)}>✕</button>
      </div>

      {cartLoadingData && <p>Loading cart...</p>}
      {!cartLoadingData && cartItems[0]?.dish?.restaurant?.name && <div className="cart-restaurant"><span>Your order from</span><strong>{cartItems[0].dish.restaurant.name}</strong></div>}

      {!cartLoadingData && cartItems.length === 0 && (
        <div className="cart-empty-state">
          <span className="cart-empty-icon" aria-hidden="true">♡</span>
          <h3>Your next favourite meal is waiting</h3>
          <p>Your cart is empty for now. Explore nearby kitchens and find something lovely.</p>
          <button className="checkout-button" onClick={() => { setCartOpen(false); document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' }) }}>Explore restaurants <span aria-hidden="true">→</span></button>
        </div>
      )}
      {cartMessage && (
  <p className="cart-message" role="alert">
    {cartMessage}
  </p>
)}


{!cartLoadingData && cartItems.map((item) => (
  <div className="cart-item" key={item.id}>
    <div className="cart-item-details">
      <h3>{item.dish.name}</h3>
      <p>₹{item.dish.price} each</p>

      <div className="quantity-controls">
        <button
          disabled={item.quantity <= 1}
          onClick={() => handleQuantityChange(item, item.quantity - 1)}
        >
          −
        </button>

        <span>{item.quantity}</span>

        <button
          disabled={item.quantity >= 20}
          onClick={() => handleQuantityChange(item, item.quantity + 1)}
        >
          +
        </button>

        <button
          className="remove-button"
          onClick={() => handleRemoveItem(item)}
        >
          🗑️
        </button>
      </div>
    </div>

    <strong>₹{item.dish.price * item.quantity}</strong>
  </div>
))}


{!cartLoadingData && cartItems.length > 0 && (
  <>
    <div className="cart-total">
      <div className="cart-subtotal-line"><span>Item subtotal</span><strong>₹{cartTotal}</strong></div>
      <small>Applicable charges, if any, are shown in checkout.</small>
      <h3><span>Total</span><strong>₹{cartTotal}</strong></h3>
    </div>

    <button
      className="checkout-button"
      onClick={() => handleCheckout(false)}
      disabled={checkoutLoading}
    >
      {checkoutLoading ? 'Preparing order...' : 'Proceed to Checkout →'}
    </button>

    <button
      className="checkout-back-button"
      onClick={handleClearCart}
    >
      Clear Cart
    </button>
  </>
)}

    </div>
  </div>
)}

{ordersOpen && (
  <div className="cart-overlay" onClick={() => setOrdersOpen(false)}>
    <div className="cart-drawer" onClick={(e) => e.stopPropagation()}>
      <div className="cart-header">
        <h2>My Orders 📦</h2>
        <button onClick={() => setOrdersOpen(false)}>✕</button>
      </div>

      {ordersMessage && (
        <p className="cart-message" role="status">{ordersMessage}</p>
      )}
      {ordersLoading && <p>Loading orders...</p>}
      {!ordersLoading && orders.length === 0 && <p>No orders placed yet.</p>}

      {!ordersLoading && orders.map((order) => (
        <div className="order-history-item" key={order.id}>
          <div className="order-history-top">
            <strong>{order.restaurant?.name || 'Restaurant'}</strong>
            <span className={`order-status-badge order-status-${String(order.status || '').toLowerCase()}`}>{order.status}</span>
          </div>
          <p className="order-meta-line">ID: {order.id}</p>
          <p className="order-meta-line">
            Total: ₹{order.total}
            {order.etaMinutes ? ` · ETA ~${order.etaMinutes} min` : ''}
          </p>
          <p className="order-meta-line">
            {(order.items || []).map((i) => `${i.quantity}× ${i.dish?.name || i.dishId}`).join(', ')}
          </p>
          {['PLACED', 'ACCEPTED'].includes(order.status) && (
            <button
              className="checkout-back-button"
              onClick={() => handleCancelOrder(order.id)}
            >
              Cancel Order
            </button>
          )}
        </div>
      ))}
    </div>
  </div>
)}

{genieOpen && (
  <div className="cart-overlay" onClick={() => setGenieOpen(false)}>
    <div className="cart-drawer genie-drawer" onClick={(e) => e.stopPropagation()}>
      <div className="cart-header">
        <h2>Twiggy Genie AI ✨</h2>
        <div className="genie-header-actions">
          <button
            className="nav-link-button"
            onClick={async () => {
              await resetAgentChat().catch(() => {})
              setGeniePending(false)
              setGeniePendingHighValue(false)
              setGenieConfirmationId('')
              setGenieMessages([
                { role: 'assistant', text: 'Conversation reset. What would you like to order?' }
              ])
            }}
          >
            Reset
          </button>
          <button onClick={() => setGenieOpen(false)}>✕</button>
        </div>
      </div>

      {profile && (
        <p className="genie-profile-note">
          City: {profile.city} · Diet: {profile.diet} · Allergens: {profile.allergens?.length ? profile.allergens.join(', ') : 'none'} · Budget: ₹{profile.budget}
        </p>
      )}

      <div className="genie-messages">
        {genieMessages.map((msg, idx) => (
          <div key={idx} className={`genie-msg genie-msg-${msg.role} ${msg.kind ? `genie-msg-${msg.kind}` : ''}`}>
            <p className="genie-msg-text">{msg.text}</p>
            {msg.toolCalls?.length > 0 && (
              <section className="genie-tool-timeline" aria-label="MCP tool activity">
                <h4>Activity</h4>
                {groupConsecutiveToolCalls(msg.toolCalls).map((group, toolIndex) => {
                  const state = group.running ? 'Working' : group.failed ? 'Failed' : 'Completed'
                  const stateClass = group.running ? 'is-running' : group.failed ? 'is-failed' : 'is-completed'
                  return (
                    <div
                      className={`genie-tool-row ${stateClass}`}
                      key={`${group.tool || 'activity'}-${toolIndex}`}
                      aria-label={`${toolActivityLabels[group.tool] || 'Checking details'}: ${state}${group.count > 1 ? `, ${group.count} calls` : ''}`}
                    >
                      <span className="genie-tool-status" aria-hidden="true">{group.running ? '◌' : group.failed ? '!' : '✓'}</span>
                      <strong>{toolActivityLabels[group.tool] || 'Checking details'}</strong>
                      {group.count > 1 && <span className="genie-tool-count">×{group.count}</span>}
                      <span className="genie-tool-state">{state}</span>
                    </div>
                  )
                })}
              </section>
            )}
            {msg.orderPreview && (
              <section className="genie-order-preview">
                <div className="genie-preview-heading"><span>Order preview</span><small>Review before confirming</small></div>
                {msg.orderPreview.restaurant?.name && <strong className="genie-preview-restaurant">{msg.orderPreview.restaurant.name}</strong>}
                {(msg.orderPreview.items || []).map((item, itemIndex) => (
                  <div className="genie-preview-item" key={`${item.dishId || item.name}-${itemIndex}`}>
                    <span>{item.quantity} × {item.name}</span>
                    <strong>₹{Number(item.unitPrice) * Number(item.quantity)}</strong>
                  </div>
                ))}
                {msg.orderPreview.etaMinutes && <p className="genie-preview-meta">Estimated delivery · ~{msg.orderPreview.etaMinutes} min</p>}
                {msg.orderPreview.expiresAt && <p className="genie-preview-meta">Confirmation expires · {new Date(msg.orderPreview.expiresAt).toLocaleTimeString()}</p>}
                {msg.orderPreview.total !== undefined && <div className="genie-preview-total"><span>Total</span><strong>₹{msg.orderPreview.total}</strong></div>}
              </section>
            )}
            {msg.order && (
              <section className="genie-order-preview genie-order-success">
                <strong>Order placed</strong>
                {msg.order.id && <p>Order ID · {msg.order.id}</p>}
                {msg.order.status && <p>Status · {msg.order.status}</p>}
                {msg.order.total !== undefined && <p>Total · ₹{msg.order.total}</p>}
              </section>
            )}
            {msg.securityFlags?.length > 0 && (
              <p className="genie-security-flag">
                🛡️ {msg.securityFlags.join(' ')}
              </p>
            )}
          </div>
        ))}
        {genieLoading && <div className="genie-msg genie-msg-assistant genie-typing" role="status" aria-live="polite"><span>Genie is finding your perfect meal...</span><i /><i /><i /></div>}
      </div>

      {(geniePendingHighValue || (geniePending && genieConfirmationId)) && (
        <div className="genie-confirm-row">
          {geniePendingHighValue && <button
            className="checkout-confirm-button"
            disabled={genieLoading}
            onClick={() => handleGenieSend('confirm')}
          >
            Approve &gt; ₹2,000 Preview
          </button>}
          {geniePending && genieConfirmationId && <button
            className="checkout-confirm-button"
            disabled={genieLoading}
            onClick={() => handleGenieSend('confirm')}
          >Confirm &amp; Place Order</button>}
          <button
            className="checkout-back-button"
            disabled={genieLoading}
            onClick={() => handleGenieSend('cancel')}
          >
            Cancel
          </button>
        </div>
      )}

      <form
        className="genie-input-row"
        onSubmit={(e) => {
          e.preventDefault()
          handleGenieSend()
        }}
      >
        <input
          value={genieInput}
          onChange={(e) => setGenieInput(e.target.value)}
          placeholder="e.g. spicy veg dinner under 300, no peanuts..."
          disabled={genieLoading}
        />
        <button type="submit" disabled={genieLoading || !genieInput.trim()}>
          Send
        </button>
      </form>
    </div>
  </div>
)}


      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <a className="brand" href="#home">
              <span className="brand-mark" aria-hidden="true">✳</span>
              <span className="brand-word">twiggy<span className="brand-accent">genie</span></span>
            </a>
            <p>
              Calm, safe AI-assisted food ordering powered by MCP Streamable HTTP
              and server-side dietary guardrails.
            </p>
          </div>

          <div className="footer-col">
            <h4>Explore</h4>
            <a href="#home">Discover</a>
            <a href="#restaurants">Restaurants</a>
            <button className="footer-link-btn" onClick={() => setGenieOpen(true)}>Genie AI</button>
            <button
              className="footer-link-btn"
              onClick={async () => {
                setOrdersOpen(true)
                await loadOrders()
              }}
            >
              My Orders
            </button>
          </div>

          <div className="footer-col">
            <h4>Cities</h4>
            <span>Bengaluru · Mumbai</span>
            <span>Delhi · Hyderabad</span>
            <span>Chennai · Pune</span>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2026 Twiggy Genie. Good food, great decisions.</p>
          <span>Safe ordering · Confirmation required</span>
        </div>
      </footer>
    </div>
  )
}

export default App
