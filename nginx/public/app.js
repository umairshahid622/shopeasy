const state = {
  products: [],
  categories: ['All'],
  selectedCategory: 'All',
  searchQuery: '',
  cart: JSON.parse(localStorage.getItem('shopeasy_cart') || '[]'),
  token: localStorage.getItem('shopeasy_token') || null,
  user: JSON.parse(localStorage.getItem('shopeasy_user') || 'null'),
  authMode: 'login',
  replicaHits: {
    'catalogue-1': 0,
    'catalogue-2': 0,
    'catalogue-3': 0
  },
  logs: []
};

const $ = (id) => document.getElementById(id);

function formatPKR(amount) {
  return `PKR ${Math.round(Number(amount || 0)).toLocaleString('en-PK')}`;
}

function showToast(message, type = 'info') {
  const el = $('toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function addLog(message, level = 'ok') {
  const ts = new Date().toLocaleTimeString();
  state.logs.unshift({ ts, message, level });
  if (state.logs.length > 40) state.logs.pop();
  renderEventLog();
}

function recordReplicaHit(replica, version) {
  if (!replica) return;
  state.replicaHits[replica] = (state.replicaHits[replica] || 0) + 1;
  $('servedByBadge').textContent = `Replica: ${replica}`;
  $('versionBadge').textContent = `Image: ${version || 'v1'}`;
  $('statReplica').textContent = replica;
  $('statVersion').textContent = version || 'v1';
  renderDistribution();
}

function renderDistribution() {
  const container = $('distributionBars');
  const entries = Object.entries(state.replicaHits);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  container.innerHTML = entries
    .map(([name, count]) => {
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return `
        <div class="bar-row">
          <div class="bar-meta">
            <span>${name}</span>
            <span>${count} reqs (${pct}%)</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderEventLog() {
  const el = $('eventLog');
  if (state.logs.length === 0) {
    el.innerHTML = '<div class="muted">No events recorded yet.</div>';
    return;
  }
  el.innerHTML = state.logs
    .map((entry) => `<div class="log-${entry.level}">[${entry.ts}] ${entry.message}</div>`)
    .join('');
}

async function fetchProducts() {
  const params = new URLSearchParams();
  if (state.selectedCategory && state.selectedCategory !== 'All') {
    params.set('category', state.selectedCategory);
  }
  if (state.searchQuery.trim()) {
    params.set('q', state.searchQuery.trim());
  }

  try {
    const res = await fetch(`/api/products?${params.toString()}`, { cache: 'no-store' });
    const data = await res.json();

    if (!res.ok) {
      addLog(`GET /api/products -> HTTP ${res.status} (${data.error || 'Error'})`, 'err');
      $('productGrid').innerHTML = `
        <div class="loading-card">
          <strong>Catalogue Service Error (HTTP ${res.status})</strong><br/>
          ${data.error || 'Unable to load products'}<br/>
          <span class="muted">If you deployed <code>v2-broken</code>, run <code>./scripts/demo-rollback.sh</code> to roll back to <code>v1</code>.</span>
        </div>
      `;
      return;
    }

    state.products = data.products || [];
    if (Array.isArray(data.categories)) {
      state.categories = ['All', ...data.categories];
    }

    recordReplicaHit(data.servedBy, data.version);
    addLog(`GET /api/products -> 200 OK via ${data.servedBy} (${data.version})`, 'ok');
    renderCategories();
    renderProducts();
  } catch (err) {
    addLog(`GET /api/products -> Network failure: ${err.message}`, 'err');
    $('productGrid').innerHTML = `<div class="loading-card">Could not reach catalogue API: ${err.message}</div>`;
  }
}

function renderCategories() {
  const el = $('categoryFilters');
  el.innerHTML = state.categories
    .map(
      (cat) => `
      <button class="chip ${cat === state.selectedCategory ? 'active' : ''}" data-cat="${cat}">
        ${cat}
      </button>
    `
    )
    .join('');

  el.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.dataset.cat;
      fetchProducts();
    });
  });
}

function renderProducts() {
  const grid = $('productGrid');
  if (state.products.length === 0) {
    grid.innerHTML = '<div class="loading-card">No matching products found.</div>';
    return;
  }

  grid.innerHTML = state.products
    .map((p) => {
      const badgeHtml = p.promoTag
        ? `<span class="tag-badge tag-promo">${p.promoTag}</span>`
        : p.badge
        ? `<span class="tag-badge">${p.badge}</span>`
        : '';

      const priceHtml = p.originalPrice
        ? `<span class="price-strike">${formatPKR(p.originalPrice)}</span><span class="price">${formatPKR(p.price)}</span>`
        : `<span class="price">${formatPKR(p.price)}</span>`;

      return `
        <article class="product-card">
          <div>
            <div class="product-top">
              <span class="cat-label">${p.category}</span>
              ${badgeHtml}
            </div>
            <h3 class="product-title">${p.name}</h3>
            <p class="product-desc">${p.description}</p>
          </div>
          <div class="product-footer">
            <div>
              <div>${priceHtml}</div>
              <div class="stock">${p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}</div>
            </div>
            <button class="btn btn-primary" ${p.stock === 0 ? 'disabled' : ''} data-add="${p.id}">
              Add to Cart
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => addToCart(Number(btn.dataset.add)));
  });
}

function saveCart() {
  localStorage.setItem('shopeasy_cart', JSON.stringify(state.cart));
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  $('cartCount').textContent = String(count);
}

function addToCart(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;

  const existing = state.cart.find((item) => item.productId === productId);
  if (existing) {
    if (existing.quantity < product.stock) {
      existing.quantity += 1;
    } else {
      showToast('Reached available stock limit', 'error');
      return;
    }
  } else {
    state.cart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: 1
    });
  }

  saveCart();
  showToast(`Added ${product.name} to cart`, 'success');
}

function renderCartModal() {
  const container = $('cartItems');
  if (state.cart.length === 0) {
    container.innerHTML = '<p class="muted">Your cart is empty.</p>';
    $('cartTotal').textContent = formatPKR(0);
    return;
  }

  let total = 0;
  container.innerHTML = state.cart
    .map((item, idx) => {
      const subtotal = item.price * item.quantity;
      total += subtotal;
      return `
        <div class="cart-row">
          <div>
            <strong>${item.name}</strong>
            <div class="muted small">${formatPKR(item.price)} &times; ${item.quantity}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <strong>${formatPKR(subtotal)}</strong>
            <button class="btn btn-outline" data-remove="${idx}" style="padding:4px 8px;">&times;</button>
          </div>
        </div>
      `;
    })
    .join('');

  $('cartTotal').textContent = formatPKR(total);
  container.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.cart.splice(Number(btn.dataset.remove), 1);
      saveCart();
      renderCartModal();
    });
  });
}

async function placeOrder() {
  if (state.cart.length === 0) {
    showToast('Your cart is empty', 'error');
    return;
  }
  if (!state.token) {
    closeModal('cartModal');
    openModal('authModal');
    showToast('Please sign in to place an order', 'info');
    return;
  }

  const shippingAddress = $('shippingInput').value.trim();
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.token}`
      },
      body: JSON.stringify({
        items: state.cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        shippingAddress
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Order failed', 'error');
      return;
    }

    state.cart = [];
    saveCart();
    closeModal('cartModal');
    showToast(`Order #${data.order.id} confirmed!`, 'success');
    addLog(`POST /api/orders -> Order #${data.order.id} (${formatPKR(data.order.totalAmount)}) persisted`, 'ok');
    fetchProducts();
    fetchOrderStats();
    fetchOrders();
  } catch (err) {
    showToast(`Checkout error: ${err.message}`, 'error');
  }
}

async function fetchOrders() {
  const container = $('ordersList');
  if (!state.token) {
    container.innerHTML = '<div class="loading-card">Sign in to view your persisted order history.</div>';
    return;
  }

  try {
    const res = await fetch('/api/orders', {
      headers: { Authorization: `Bearer ${state.token}` }
    });
    const data = await res.json();
    if (!res.ok) {
      container.innerHTML = `<div class="loading-card">${data.error || 'Could not load orders'}</div>`;
      return;
    }

    if (!data.orders || data.orders.length === 0) {
      container.innerHTML = '<div class="loading-card">No orders placed yet. Add items from the storefront to place your first order!</div>';
      return;
    }

    container.innerHTML = data.orders
      .map(
        (o) => `
        <div class="order-card">
          <div class="order-head">
            <div>
              <strong>Order #${o.id}</strong>
              <span class="tag-badge" style="margin-left:8px;">${o.status}</span>
            </div>
            <div class="muted small">${new Date(o.createdAt).toLocaleString()}</div>
          </div>
          ${o.items
            .map(
              (item) => `
              <div class="order-item-row">
                <span>${item.productName} &times; ${item.quantity}</span>
                <span>${formatPKR(item.unitPrice * item.quantity)}</span>
              </div>
            `
            )
            .join('')}
          <div class="order-item-row" style="border-top:1px solid var(--border);margin-top:8px;padding-top:8px;">
            <span class="muted small">Ship to: ${o.shippingAddress}</span>
            <strong>Total: ${formatPKR(o.totalAmount)}</strong>
          </div>
        </div>
      `
      )
      .join('');
  } catch (err) {
    container.innerHTML = `<div class="loading-card">Error loading orders: ${err.message}</div>`;
  }
}

async function fetchOrderStats() {
  try {
    const res = await fetch('/api/orders/stats', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    $('statTotalOrders').textContent = String(data.totalOrders);
    $('statRevenue').textContent = formatPKR(data.totalRevenue);
  } catch {
    // ignore background polling errors
  }
}

async function pollHealth() {
  const endpoints = [
    ['nginx', '/health/nginx'],
    ['catalogue', '/health/catalogue'],
    ['auth', '/health/auth'],
    ['orders', '/health/orders']
  ];

  await Promise.all(
    endpoints.map(async ([key, url]) => {
      const el = document.querySelector(`.health-dot[data-svc="${key}"]`);
      try {
        const res = await fetch(url, { cache: 'no-store' });
        el.classList.toggle('up', res.ok);
        el.classList.toggle('down', !res.ok);
      } catch {
        el.classList.remove('up');
        el.classList.add('down');
      }
    })
  );
}

function updateAuthUI() {
  const btn = $('openAuthBtn');
  if (state.user) {
    btn.textContent = `${state.user.fullName} (Sign Out)`;
  } else {
    btn.textContent = 'Sign In';
  }
}

function setAuthMode(mode) {
  state.authMode = mode;
  $('modeLoginBtn').classList.toggle('active', mode === 'login');
  $('modeRegisterBtn').classList.toggle('active', mode === 'register');
  $('fullNameField').classList.toggle('hidden', mode === 'login');
  $('authModalTitle').textContent = mode === 'login' ? 'Sign In to ShopEasy' : 'Create ShopEasy Account';
  $('authSubmitBtn').textContent = mode === 'login' ? 'Sign In' : 'Register';
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const email = $('emailInput').value.trim();
  const password = $('passwordInput').value;
  const fullName = $('fullNameInput').value.trim();

  const endpoint = state.authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
  const payload = state.authMode === 'login' ? { email, password } : { fullName, email, password };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Authentication failed', 'error');
      return;
    }

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('shopeasy_token', data.token);
    localStorage.setItem('shopeasy_user', JSON.stringify(data.user));
    updateAuthUI();
    closeModal('authModal');
    showToast(`Welcome, ${data.user.fullName}!`, 'success');
    fetchOrders();
  } catch (err) {
    showToast(`Auth error: ${err.message}`, 'error');
  }
}

async function runLoadBalancerBurst() {
  const btn = $('burstBtn');
  btn.disabled = true;
  btn.textContent = 'Sending 18 requests...';
  addLog('Starting 18-request burst to verify Nginx round-robin load balancing...', 'warn');

  let okCount = 0;
  for (let i = 1; i <= 18; i += 1) {
    try {
      const res = await fetch(`/api/products?burst=${i}&t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        okCount += 1;
        recordReplicaHit(data.servedBy, data.version);
        addLog(`Burst #${i} -> 200 OK served by ${data.servedBy} (${data.version})`, 'ok');
      } else {
        addLog(`Burst #${i} -> HTTP ${res.status} (${data.error || 'error'})`, 'err');
      }
    } catch (err) {
      addLog(`Burst #${i} -> Failed: ${err.message}`, 'err');
    }
  }

  showToast(`Burst complete: ${okCount}/18 succeeded`, okCount === 18 ? 'success' : 'error');
  btn.disabled = false;
  btn.textContent = 'Send 18 Requests (Test Load Balancer)';
}

async function simulateReplicaCrash() {
  const btn = $('crashBtn');
  btn.disabled = true;
  addLog('Triggering controlled crash on one catalogue replica...', 'warn');

  try {
    const res = await fetch('/api/products/simulate-crash', { method: 'POST' });
    const data = await res.json();
    addLog(`CRASHED ${data.crashedInstance} — verifying zero-downtime Nginx failover!`, 'err');
    showToast(`Crashed ${data.crashedInstance}! Watching failover...`, 'info');

    // Immediately fire 9 follow-up requests to prove zero downtime while Docker restarts the crashed container
    for (let i = 1; i <= 9; i += 1) {
      await new Promise((r) => setTimeout(r, 350));
      const probe = await fetch(`/api/products?failoverCheck=${i}&t=${Date.now()}`, { cache: 'no-store' });
      const pData = await probe.json();
      if (probe.ok) {
        recordReplicaHit(pData.servedBy, pData.version);
        addLog(`Failover probe #${i} -> 200 OK served by ${pData.servedBy}`, 'ok');
      } else {
        addLog(`Failover probe #${i} -> HTTP ${probe.status}`, 'err');
      }
    }
  } catch (err) {
    addLog(`Crash simulation error: ${err.message}`, 'err');
  } finally {
    btn.disabled = false;
  }
}

function openModal(id) {
  $(id).classList.remove('hidden');
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

function init() {
  saveCart();
  updateAuthUI();
  renderDistribution();

  // Tab navigation
  document.querySelectorAll('.tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      tabBtn.classList.add('active');
      $(`tab-${tabBtn.dataset.tab}`).classList.add('active');
      if (tabBtn.dataset.tab === 'orders') fetchOrders();
      if (tabBtn.dataset.tab === 'monitor') fetchOrderStats();
    });
  });

  // Search input debounce
  let searchTimer;
  $('searchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchProducts, 250);
  });

  $('refreshCatalogueBtn').addEventListener('click', fetchProducts);
  $('refreshOrdersBtn').addEventListener('click', fetchOrders);
  $('burstBtn').addEventListener('click', runLoadBalancerBurst);
  $('crashBtn').addEventListener('click', simulateReplicaCrash);

  // Auth modal controls
  $('openAuthBtn').addEventListener('click', () => {
    if (state.user) {
      state.token = null;
      state.user = null;
      localStorage.removeItem('shopeasy_token');
      localStorage.removeItem('shopeasy_user');
      updateAuthUI();
      showToast('Signed out', 'info');
      fetchOrders();
    } else {
      openModal('authModal');
    }
  });
  $('modeLoginBtn').addEventListener('click', () => setAuthMode('login'));
  $('modeRegisterBtn').addEventListener('click', () => setAuthMode('register'));
  $('fillDemoBtn').addEventListener('click', () => {
    setAuthMode('login');
    $('emailInput').value = 'demo@shopeasy.local';
    $('passwordInput').value = 'Password123!';
  });
  $('authForm').addEventListener('submit', handleAuthSubmit);

  // Cart modal controls
  $('openCartBtn').addEventListener('click', () => {
    renderCartModal();
    openModal('cartModal');
  });
  $('checkoutBtn').addEventListener('click', placeOrder);

  // Modal close handlers
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });

  // Initial load & periodic health checks
  fetchProducts();
  fetchOrderStats();
  pollHealth();
  setInterval(pollHealth, 5000);
}

init();
