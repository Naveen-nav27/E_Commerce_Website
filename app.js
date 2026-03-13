/* ═══════════════════════════════════════════════════════════════
   SmartStock Enterprise – app.js
   Features:
     • Product CRUD (add / edit / remove)
     • Low-stock alerts (qty < 5)
     • Cart with 7-minute atomic lock + countdown timer
     • Admin panel: inventory table, refill log, alert list
     • Toast notifications
═══════════════════════════════════════════════════════════════ */

'use strict';

/* ─────────────────────────  STATE  ──────────────────────────── */

const LOCK_DURATION = 7 * 60; // seconds  (7 minutes)
const LOW_STOCK_THRESHOLD = 5;
const SLIDE_DURATION = 5000; // 5 seconds


let defaultProducts = [
  { id: 1, name: 'Premium Full Cream Milk', category: 'Dairy', price: 62, mrp: 68, qty: 24, unit: '1L', image: 'prod_aavin_milk.png', desc: 'Fresh, nutrient-rich full cream milk.' },
  { id: 2, name: 'Aashirvaad Whole Wheat Atta', category: 'Groceries', price: 289, mrp: 310, qty: 12, unit: '5kg', image: 'prod_aashirwaad_atta.png', desc: 'Sourced from organic local farms.' },
  { id: 3, name: 'Hand-Cooked Sea Salt Chips', category: 'Snacks', price: 45, mrp: 50, qty: 8, unit: '50g', image: 'prod_chips.png', desc: 'Artisanal potato chips with sea salt.' },
  { id: 4, name: 'Freshly Squeezed Orange Juice', category: 'Beverages', price: 120, mrp: 140, qty: 8, unit: '1L', image: 'prod_juice.png', desc: '100% natural, no added sugar.' },
  { id: 5, name: 'Luxury Moisturizing Bar', category: 'Personal Care', price: 85, mrp: 100, qty: 12, unit: '125g', image: 'prod_soap.png', desc: 'Infused with natural essential oils.' },
  { id: 6, name: 'Artisan Sourdough Bread', category: 'Bakery', price: 75, mrp: 90, qty: 5, unit: '500g', image: 'prod_real_bread.png', desc: 'Slow-fermented for superior taste.' },
  { id: 7, name: 'Gourmet Truffle Noodles', category: 'Snacks', price: 120, mrp: 150, qty: 6, unit: '180g', image: 'prod_noodles.png', desc: 'Premium noodles with real truffle oil.' },
  { id: 8, name: 'Himalayan Pink Salt', category: 'Groceries', price: 85, mrp: 110, qty: 30, unit: '1kg', image: 'prod_salt.png', desc: 'Pure, mineral-rich pink salt.' },
  { id: 9, name: 'Amul Unsalted Butter', category: 'Dairy', price: 110, mrp: 130, qty: 7, unit: '200g', image: 'prod_amul_butter.png', desc: 'High-fat, cultured cream butter.' },
  { id: 10, name: 'Artisan Cold Brew Coffee', category: 'Beverages', price: 150, mrp: 180, qty: 4, unit: '250ml', image: 'prod_coffee_bottle.png', desc: 'Dark roast, smooth cold brew.' },
  { id: 11, name: 'Argan Oil Shampoo', category: 'Personal Care', price: 299, mrp: 350, qty: 15, unit: '300ml', image: 'prod_shampoo.png', desc: 'Sulfate-free nourishing shampoo.' },
  { id: 12, name: 'Gentle Foaming Face Wash', category: 'Personal Care', price: 199, mrp: 250, qty: 20, unit: '150ml', image: 'prod_facewash.png', desc: 'Daily cleanser for sensitive skin.' },
  { id: 13, name: 'Intense Hydration Body Lotion', category: 'Personal Care', price: 249, mrp: 300, qty: 18, unit: '400ml', image: 'prod_lotion.png', desc: 'Non-greasy 24hr moisture lock.' },
  { id: 14, name: 'Milky Mist Ice Cream', category: 'Dairy', price: 150, mrp: 180, qty: 10, unit: '500ml', image: 'prod_icecream.png', desc: 'Rich and creamy Milky Mist ice cream.' },
  { id: 15, name: 'Fresh Creamy Curd', category: 'Dairy', price: 45, mrp: 50, qty: 20, unit: '500g', image: 'prod_curd.png', desc: 'Thick and delicious fresh curd.' },
];

let products = [];
let refillLog = []; 

async function loadData() {
  console.log('Fetching data from Supabase...');
  try {
    const [pRes, rRes] = await Promise.all([
      supabaseClient.from('products').select('*').order('id', { ascending: true }),
      supabaseClient.from('refill_log').select('*').order('logged_at', { ascending: false }).limit(20)
    ]);

    if (pRes.error) throw pRes.error;
    
    // Map 'description' from DB to 'desc' for UI
    products = (pRes.data || []).map(p => ({
      ...p,
      desc: p.description || p.desc
    }));

    if (products.length === 0) {
      products = [...defaultProducts];
    }

    refillLog = rRes.data || [];
    
    // Initial UI render
    renderProducts();
    renderRefillLogUI();
    updateStats();
    checkLowStock();

  } catch (err) {
    console.error('Error loading data from Supabase:', err);
    products = [...defaultProducts];
  }
}

let cart = {};        // { productId: { qty, lockExpiry } }
let lockTimers = {};        // { productId: intervalId }
let currentCategory = 'all';
let editingId = null;
let deletingId = null;

let currentSlide = 0;
let slideInterval = null;



/* ─────────────────────────  HERO SLIDER ──────────────────────── */

function initHeroSlider() {
  const slides = document.querySelectorAll('.hero-slide');
  if (!slides.length) return;
  startSlideTimer();
}

function startSlideTimer() {
  stopSlideTimer();
  slideInterval = setInterval(nextSlide, SLIDE_DURATION);
}

function stopSlideTimer() {
  if (slideInterval) clearInterval(slideInterval);
}

function goSlide(n) {
  const slides = document.querySelectorAll('.hero-slide');
  const dots = document.querySelectorAll('.hero-dot');
  const ticker = document.querySelector('.hero-ticker');
  if (!slides.length) return;

  // Add flicker effect
  if (ticker) {
    ticker.classList.add('ticker-flicker');
    setTimeout(() => ticker.classList.remove('ticker-flicker'), 200);
  }

  currentSlide = (n + slides.length) % slides.length;

  slides.forEach((s, i) => {
    s.classList.toggle('active', i === currentSlide);
  });
  dots.forEach((d, i) => {
    d.classList.toggle('active', i === currentSlide);
  });

  startSlideTimer();
}

function nextSlide() {
  const slides = document.querySelectorAll('.hero-slide');
  if (!slides.length) return;
  goSlide(currentSlide + 1);
}

/* ─────────────────────────  INIT  ──────────────────────────── */


window.onload = () => {
  // Start on landing page, don't run store logic until needed
  const landing = document.getElementById('landing-page');
  const store = document.getElementById('store-front');

  if (landing) landing.classList.remove('fade-out');
  if (store) store.classList.add('hidden');
};

/* ─────────────────────────  VIEW TRANSITIONS  ───────────────── */

function showStore() {
  const landing = document.getElementById('landing-page');
  const store = document.getElementById('store-front');

  if (landing) {
    landing.classList.add('fade-out');
    setTimeout(() => {
      landing.classList.add('hidden');
      if (store) {
        store.classList.remove('hidden');
        // Initialize store logic (Client side only)
        renderProducts();
        initHeroSlider();
        window.scrollTo(0, 0);
      }
    }, 600);
  }
}

function showAdminPanel() {
  openLoginModal();
}

function openLoginModal() {
  const userEl = document.getElementById('loginUser');
  const passEl = document.getElementById('loginPass');
  if (userEl) userEl.value = '';
  if (passEl) passEl.value = '';
  openModal('loginModalOverlay');
}



function exitToLanding() {
  const landing = document.getElementById('landing-page');
  const store = document.getElementById('store-front');

  if (store) store.classList.add('hidden');
  if (landing) {
    landing.classList.remove('hidden');
    landing.classList.remove('fade-out');
  }
  // Stop background activities
  stopSlideTimer();
}

function proceedToAdmin() {
  renderProducts();
  checkLowStock();
  updateStats();
  renderAdminTable();
  renderAlerts();
  populateRefillDropdown();

  // Switch to dashboard tab and ensure it's visible
  const dashboardBtn = document.querySelector('.atab');
  if (dashboardBtn) switchAdminTab('dashboard', dashboardBtn);

  openModal('adminModalOverlay');
  window.scrollTo(0, 0);
}





/* ─────────────────────────  RENDER  ────────────────────────── */

function renderProducts() {
  const grid = document.getElementById('productGrid');
  const empty = document.getElementById('emptyState');
  const search = document.getElementById('searchInput').value.toLowerCase().trim();

  const filtered = products.filter(p => {
    const catOk = (currentCategory === 'all') || (p.category === currentCategory);
    const searchOk = !search || p.name.toLowerCase().includes(search) || p.category.toLowerCase().includes(search);
    return catOk && searchOk;
  });

  grid.innerHTML = '';

  if (!filtered.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  filtered.forEach((p, i) => {
    const card = buildCard(p, i);
    grid.appendChild(card);
  });

  updateStats();
  checkLowStock();
  renderAdminTable();
  renderAlerts();
  populateRefillDropdown();
}

function buildCard(p, idx) {
  const cartItem = cart[p.id];
  const cartQty = cartItem ? cartItem.qty : 0;
  const isOutOfStk = p.qty === 0;
  const isLow = p.qty > 0 && p.qty < LOW_STOCK_THRESHOLD;
  const discount = p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;

  const div = document.createElement('div');
  div.className = `product-card${isLow ? ' low-stock' : ''}${isOutOfStk ? ' out-of-stock' : ''}`;
  div.style.animationDelay = `${idx * 0.04}s`;

  div.innerHTML = `
    <div class="card-badges">
      ${isOutOfStk ? '<span class="badge out">Sold Out</span>' : ''}
      ${isLow && !isOutOfStk ? '<span class="badge low">Few Remaining</span>' : ''}
      ${discount >= 5 ? `<span class="badge sale">${discount}% Off</span>` : ''}
    </div>
    <div class="card-img-container">
      <img src="${p.image || 'placeholder_product.png'}" alt="${p.name}" class="card-img" />
    </div>
    <div class="card-body">
      <div class="card-name">${p.name}</div>
      <div class="card-unit">${p.unit || ''} · ${p.category}</div>
      <div class="card-price-row">
        <span class="card-price">₹${p.price}</span>
        ${p.mrp > p.price ? `<span class="card-mrp">₹${p.mrp}</span>` : ''}
      </div>

      <div class="card-stock-info ${p.qty === 0 ? 'critical' : p.qty < LOW_STOCK_THRESHOLD ? 'warn-level' : ''}">
        ${stockLabel(p.qty)}
      </div>
      <div class="cart-control" id="ctrl_${p.id}">
        ${renderCartControl(p, cartQty)}
      </div>
    </div>
    <!-- Admin actions hidden in shop view -->

  `;
  return div;
}

function stockLabel(qty) {
  if (qty === 0) return 'Sold Out';
  if (qty === 1) return 'Only 1 item left';
  if (qty < LOW_STOCK_THRESHOLD) return `Limited: ${qty} remaining`;
  return 'In Stock';
}

function renderCartControl(p, cartQty) {
  if (p.qty === 0 && cartQty === 0) {
    return `<button class="add-btn" disabled>Out of Stock</button>`;
  }
  if (cartQty === 0) {
    return `<button class="add-btn" onclick="addToCart(${p.id})">Add to Cart</button>`;
  }

  return `
    <div class="qty-ctrl">
      <button onclick="changeCartQty(${p.id},-1)">–</button>
      <span>${cartQty}</span>
      <button onclick="changeCartQty(${p.id},1)" ${p.qty <= 0 ? 'disabled' : ''}>+</button>
    </div>
  `;
}

function updateCartControl(productId) {
  const p = products.find(x => x.id === productId);
  if (!p) return;
  const el = document.getElementById(`ctrl_${productId}`);
  if (el) el.innerHTML = renderCartControl(p, cart[productId] ? cart[productId].qty : 0);
}

/* ─────────────────────────  STATS  ─────────────────────────── */

function updateStats() {
  const total = products.length;
  const low = products.filter(p => p.qty > 0 && p.qty < LOW_STOCK_THRESHOLD).length;
  const value = products.reduce((s, p) => s + p.price * p.qty, 0);

  const totalEl = document.getElementById('totalProducts');
  const lowEl = document.getElementById('totalLow');
  const valEl = document.getElementById('totalValue');


  const dash = document.getElementById('atab_dashboard');

  if (dash) {
    dash.innerHTML = `
      <div class="admin-stats-grid">
        <div class="stat-card">
          <i class="fas fa-boxes-stacked"></i>
          <span>${total}</span>
          <small>Total Products</small>
        </div>
        <div class="stat-card warning">
          <i class="fas fa-triangle-exclamation"></i>
          <span>${low}</span>
          <small>Low Stock</small>
        </div>
        <div class="stat-card success">
          <i class="fas fa-indian-rupee-sign"></i>
          <span>₹${value.toLocaleString()}</span>
          <small>Inventory Value</small>
        </div>
      </div>
    `;
  }
}


/* ─────────────────────────  CATEGORY  ──────────────────────── */

function filterByCategory(cat, btn) {
  currentCategory = cat;
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderProducts();
}

function filterProducts() { renderProducts(); }

function scrollToProducts() {
  document.getElementById('products-section').scrollIntoView({ behavior: 'smooth' });
}

/* ─────────────────────────  CART  ──────────────────────────── */

function addToCart(productId) {
  const p = products.find(x => x.id === productId);
  if (!p || p.qty <= 0) return;

  // Atomic lock: reserve 1 unit from stock
  p.qty--;

  if (!cart[productId]) {
    cart[productId] = { qty: 1, lockExpiry: Date.now() + LOCK_DURATION * 1000 };
    startLockTimer(productId);
  } else {
    cart[productId].qty++;
    cart[productId].lockExpiry = Date.now() + LOCK_DURATION * 1000; // refresh timer
  }

  updateCartControl(productId);
  updateCardStockInfo(productId, p.qty);
  renderCartSidebar();
  updateCartBadge();
  updateStats();
  checkLowStock();
  renderAdminTable();

  showToast(`<i class="fas fa-lock"></i> ${p.name} locked for 7 min`, 'success');
}

function changeCartQty(productId, delta) {
  const p = products.find(x => x.id === productId);
  if (!p || !cart[productId]) return;

  if (delta > 0) {
    if (p.qty <= 0) { showToast('<i class="fas fa-face-frown"></i> No more stock available', 'error'); return; }
    p.qty--;
    cart[productId].qty++;
    cart[productId].lockExpiry = Date.now() + LOCK_DURATION * 1000;
  } else {
    cart[productId].qty--;
    p.qty++;  // release the lock back
    if (cart[productId].qty <= 0) {
      // remove from cart & clear timer
      clearInterval(lockTimers[productId]);
      delete lockTimers[productId];
      delete cart[productId];
    } else {
      cart[productId].lockExpiry = Date.now() + LOCK_DURATION * 1000;
    }
  }

  updateCartControl(productId);
  updateCardStockInfo(productId, p.qty);
  renderCartSidebar();
  updateCartBadge();
  updateStats();
  checkLowStock();
  renderAdminTable();
}

/* Every second tick for a locked product */
function startLockTimer(productId) {
  if (lockTimers[productId]) clearInterval(lockTimers[productId]);
  lockTimers[productId] = setInterval(() => {
    const ci = cart[productId];
    if (!ci) { clearInterval(lockTimers[productId]); return; }
    const left = Math.max(0, Math.round((ci.lockExpiry - Date.now()) / 1000));
    // update timer pill in cart sidebar
    const pill = document.getElementById(`timer_${productId}`);
    if (pill) {
      const mm = String(Math.floor(left / 60)).padStart(2, '0');
      const ss = String(left % 60).padStart(2, '0');
      pill.innerHTML = `<i class="far fa-clock"></i> ${mm}:${ss} lock`;
      pill.className = `lock-timer${left < 60 ? ' urgent' : ''}`;
    }
    // Expired → auto-release (rollback)
    if (left <= 0) {
      autoReleaseCart(productId);
    }
  }, 1000);
}

function autoReleaseCart(productId) {
  clearInterval(lockTimers[productId]);
  delete lockTimers[productId];
  const ci = cart[productId];
  if (!ci) return;
  const p = products.find(x => x.id === productId);
  if (p) p.qty += ci.qty; // return to stock
  delete cart[productId];
  renderCartSidebar();
  updateCartBadge();
  updateStats();
  checkLowStock();
  renderProducts();
  showToast(`<i class="fas fa-clock"></i> Lock expired for ${p ? p.name : 'item'} – returned to stock`, 'warn');
}

function renderCartSidebar() {
  const container = document.getElementById('cartItems');
  const footer = document.getElementById('cartFooter');
  const entries = Object.entries(cart);

  if (!entries.length) {
    container.innerHTML = `
      <div class="cart-empty-state">
        <i class="fas fa-cart-shopping"></i>
        <p>Your cart is empty</p>
      </div>
    `;
    footer.style.display = 'none';
    return;
  }

  let total = 0;
  container.innerHTML = '';
  entries.forEach(([idStr, ci]) => {
    const pid = parseInt(idStr);
    const p = products.find(x => x.id === pid);
    if (!p) return;
    const lineTotal = p.price * ci.qty;
    total += lineTotal;

    const left = Math.max(0, Math.round((ci.lockExpiry - Date.now()) / 1000));
    const mm = String(Math.floor(left / 60)).padStart(2, '0');
    const ss = String(left % 60).padStart(2, '0');

    const el = document.createElement('div');
    el.className = 'cart-item';
    el.innerHTML = `
      <div class="cart-item-img-wrap">
        <img src="${p.image}" alt="${p.name}" class="cart-thumb">
      </div>
      <div class="cart-item-info">
        <div class="cart-item-name">${p.name}</div>
        <div class="cart-item-price">₹${p.price} × ${ci.qty} = <strong>₹${lineTotal}</strong></div>
        <div id="timer_${pid}" class="lock-timer${left < 60 ? ' urgent' : ''}"><i class="far fa-clock"></i> ${mm}:${ss} lock</div>
      </div>
      <div class="cart-item-qty">
        <button onclick="changeCartQty(${pid},-1)">–</button>
        <span>${ci.qty}</span>
        <button onclick="changeCartQty(${pid},1)">+</button>
      </div>
    `;

    container.appendChild(el);
  });

  document.getElementById('cartTotal').textContent = '₹' + total.toLocaleString('en-IN');
  footer.style.display = '';
}

function updateCartBadge() {
  const total = Object.values(cart).reduce((s, ci) => s + ci.qty, 0);
  const badge = document.getElementById('cartCount');
  if (badge) badge.textContent = total;
  // Also sync mobile cart badge
  const mobileBadge = document.getElementById('cartCountMobile');
  if (mobileBadge) mobileBadge.textContent = total;

  // Also update the main cart button icon text if it exists
  const btn = document.getElementById('cartToggle');
  if (btn) {
    btn.innerHTML = `<i class="fas fa-cart-shopping"></i> Cart (${total})`;
  }
}


function toggleCart() {
  const sidebar = document.getElementById('cartSidebar');
  const overlay = document.getElementById('cartOverlay');
  const isOpen = sidebar.classList.contains('open');
  if (!isOpen) renderCartSidebar();
  sidebar.classList.toggle('open');
  overlay.classList.toggle('active');
}

function openCheckout() {
  const entries = Object.entries(cart);
  if (!entries.length) {
    showToast('Your cart is empty!', 'error');
    return;
  }

  // Reset screen visibility for 4-step flow
  document.getElementById('payment_customer_screen').classList.remove('hidden');
  document.getElementById('payment_mode_screen').classList.add('hidden');
  document.getElementById('payment_details_screen').classList.add('hidden');
  document.getElementById('payment_status_screen').classList.add('hidden');

  // Clear inputs
  document.getElementById('cust_name').value = '';
  document.getElementById('cust_phone').value = '';
  document.getElementById('cust_address').value = '';

  toggleCart();
  openModal('paymentModalOverlay');
}

function goToPaymentMode() {
  const name = document.getElementById('cust_name').value.trim();
  const phone = document.getElementById('cust_phone').value.trim();
  const addr = document.getElementById('cust_address').value.trim();

  if (!name || phone.length < 10 || !addr) {
    showToast('Please enter valid contact details.', 'error');
    return;
  }
  switchScreen('payment_mode_screen');
}

let selectedMode = '';

function selectPaymentMode(mode) {
  const addr = document.getElementById('cust_address').value.trim();
  selectedMode = mode;
  renderPaymentMethods(mode);

  // Update Address in Details Screen
  const toAddrEl = document.querySelector('#payment_details_screen .pib-col:last-child strong');
  if (toAddrEl) toAddrEl.textContent = addr || 'Default Address';

  // Update Summary values
  const subtotalEl = document.getElementById('paySubtotal');
  const totalEl = document.getElementById('payTotal');
  let total = 0;
  Object.entries(cart).forEach(([idStr, ci]) => {
    const p = products.find(x => x.id === parseInt(idStr));
    if (p) total += p.price * ci.qty;
  });

  const formattedTotal = total.toLocaleString('en-IN');
  subtotalEl.textContent = '₹' + formattedTotal;
  totalEl.textContent = '₹' + formattedTotal;

  switchScreen('payment_details_screen');
}

function renderPaymentMethods(mode) {
  const list = document.getElementById('payMethodList');
  list.innerHTML = '';

  let methods = [];
  if (mode === 'upi') {
    methods = [
      { id: 'gpay', name: 'Google Pay', detail: 'G-Pay ID: naveen@okaxis', icon: 'fa-google', brand: 'fab' },
      { id: 'phonepe', name: 'PhonePe', detail: 'PhonePe ID: 9876543210@ybl', icon: 'fa-mobile-retro', brand: 'fas' }
    ];
  } else if (mode === 'card') {
    methods = [
      { id: 'visa', name: 'VISA Classic', detail: '**** **** 1254', icon: 'fa-cc-visa', brand: 'fab' },
      { id: 'mastercard', name: 'Master Card', detail: '**** **** 1254', icon: 'fa-cc-mastercard', brand: 'fab' }
    ];
  } else {
    methods = [
      { id: 'cod', name: 'Cash on Delivery', detail: 'Pay ₹ on arrival', icon: 'fa-hand-holding-dollar', brand: 'fas' }
    ];
  }

  methods.forEach((m, idx) => {
    const label = document.createElement('label');
    label.className = 'pay-method-card';
    label.innerHTML = `
      <input type="radio" name="prime_pay" value="${m.id}" ${idx === 0 ? 'checked' : ''} onchange="updatePayMethodSelection(this)" />
      <div class="pmc-inner">
        <div class="pmc-icon ${m.id}-icon">
          <i class="${m.brand} ${m.icon}"></i>
        </div>
        <div class="pmc-info">
          <span class="pmc-name">${m.name}</span>
          <span class="pmc-detail">${m.detail}</span>
        </div>
        <div class="pmc-radio-custom"></div>
      </div>
    `;
    list.appendChild(label);
  });
}

function switchScreen(screenId) {
  const screens = ['payment_customer_screen', 'payment_mode_screen', 'payment_details_screen', 'payment_status_screen'];
  screens.forEach(s => {
    const el = document.getElementById(s);
    if (el) el.classList.toggle('hidden', s !== screenId);
  });
}

function updatePayMethodSelection(radio) {
  // Logic could trigger field toggles if needed, but for now it just visually updates via CSS
}

async function processPremiumPayment() {
  const btn = document.getElementById('payNowBtn');
  const spinner = document.getElementById('payNowSpinner');
  const text = document.getElementById('payNowBtnText');
  const selectedMethod = document.querySelector('input[name="prime_pay"]:checked');
  const methodName = selectedMethod ? selectedMethod.parentElement.querySelector('.pmc-name').textContent : 'N/A';

  btn.disabled = true;
  spinner.classList.remove('hidden');
  text.textContent = 'Processing...';

  try {
    // Clear cart lock timers
    Object.keys(cart).forEach(pid => {
      if (lockTimers[pid]) {
        clearInterval(lockTimers[pid]);
        delete lockTimers[pid];
      }
    });

    const totalValStr = document.getElementById('payTotal').textContent.replace('₹', '').replace(/,/g, '');
    const totalVal = parseFloat(totalValStr);
    const transId = 'TXN-' + Math.random().toString(36).substr(2, 9).toUpperCase();
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const custAddr = document.getElementById('cust_address').value.trim();
    const custName = document.getElementById('cust_name').value.trim();
    const custPhone = document.getElementById('cust_phone').value.trim();

    const modeDisplay = (selectedMode || 'N/A').toUpperCase();
    
    // 1. Save main Order
    const orderData = {
      id: transId,
      customer_name: custName,
      customer_phone: custPhone,
      address: custAddr,
      total: totalVal,
      payment_method: `${modeDisplay} - ${methodName}`,
      status: 'Ordered'
    };

    const { error: orderError } = await supabaseClient.from('orders').insert([orderData]);
    if (orderError) throw orderError;

    // 2. Save Order Items
    const lineItems = Object.entries(cart).map(([pid, ci]) => {
      const p = products.find(x => x.id === parseInt(pid));
      return {
        order_id: transId,
        product_id: p ? p.id : null,
        product_name: p ? p.name : 'Unknown Product',
        qty: ci.qty,
        unit_price: p ? p.price : 0
      };
    });

    const { error: itemsError } = await supabaseClient.from('order_items').insert(lineItems);
    if (itemsError) throw itemsError;

    // 3. Update Product Quantities
    for (const pid of Object.keys(cart)) {
      const p = products.find(x => x.id === parseInt(pid));
      if (p) {
        const { error: updateError } = await supabaseClient.from('products').update({ qty: p.qty }).eq('id', p.id);
        if (updateError) console.error('Product Update Error:', updateError);
      }
    }

    // Update Success Screen
    document.getElementById('rcMethod').textContent = `${modeDisplay} - ${methodName}`;
    document.getElementById('rcDate').textContent = dateStr;
    document.getElementById('rcId').textContent = transId;
    document.getElementById('rcSubtotal').textContent = '₹' + totalVal.toLocaleString('en-IN');
    document.getElementById('rcTotal').textContent = '₹' + totalVal.toLocaleString('en-IN');

    // UI Transition
    document.getElementById('payment_details_screen').classList.add('hidden');
    document.getElementById('payment_status_screen').classList.remove('hidden');

    // Reset State
    cart = {};
    updateCartBadge();
    renderProducts();
    showToast(`<i class="fas fa-circle-check"></i> Order Placed Successfully!`, 'success');

  } catch (err) {
    console.error('Checkout Error:', err);
    showToast('Payment Failed: ' + (err.message || 'Unknown error'), 'error');
    
    // Reset button state on failure
    btn.disabled = false;
    spinner.classList.add('hidden');
    text.textContent = 'Secure Pay Now';
  }
}

/* ─────────────────────────  STOCK UI HELPERS  ──────────────── */

function updateCardStockInfo(productId, qty) {
  const cards = document.querySelectorAll('.product-card');
  cards.forEach(card => {
    const editBtn = card.querySelector('.btn-edit');
    if (!editBtn) return;
    const onclick = editBtn.getAttribute('onclick') || '';
    if (!onclick.includes(`${productId}`)) return;
    const si = card.querySelector('.card-stock-info');
    if (si) {
      si.className = `card-stock-info ${qty === 0 ? 'critical' : qty < LOW_STOCK_THRESHOLD ? 'warn-level' : ''}`;
      si.textContent = stockLabel(qty);
    }
  });
}

/* ─────────────────────────  LOW STOCK ALERTS  ──────────────── */

function checkLowStock() {
  const lowItems = products.filter(p => p.qty >= 0 && p.qty < LOW_STOCK_THRESHOLD);
  const alertBtn = document.getElementById('lowStockAlertBtn');
  const mobileAlertBtn = document.getElementById('mobileAlertBtn');

  if (!lowItems.length) {
    if (alertBtn) alertBtn.classList.add('hidden');
    if (mobileAlertBtn) mobileAlertBtn.classList.add('hidden');
    return;
  }

  // Show blinking alert button in navbar
  if (alertBtn) alertBtn.classList.remove('hidden');
  if (mobileAlertBtn) mobileAlertBtn.classList.remove('hidden');
}

function openLowStockModal() {
  const lowItems = products.filter(p => p.qty >= 0 && p.qty < LOW_STOCK_THRESHOLD);
  const listCont = document.getElementById('lowStockList');

  if (!lowItems.length) {
    showToast('No low stock items currently.', 'info');
    return;
  }

  listCont.innerHTML = '';
  lowItems.forEach(p => {
    let iconClass = 'fa-box';
    if (p.category === 'Groceries') iconClass = 'fa-basket-shopping';
    if (p.category === 'Snacks') iconClass = 'fa-cookie';
    if (p.category === 'Dairy') iconClass = 'fa-cow';
    if (p.category === 'Beverages') iconClass = 'fa-glass-water';
    if (p.category === 'Personal Care') iconClass = 'fa-sparkles';
    if (p.category === 'Bakery') iconClass = 'fa-bread-slice';

    const card = document.createElement('div');
    card.className = 'alert-item-card';
    card.innerHTML = `
      <div class="item-icon-wrap"><i class="fas ${iconClass}"></i></div>
      <div class="item-info">
        <h4>${p.name}</h4>
        <p>${p.category}</p>
      </div>
      <div class="item-qty">${p.qty} left</div>
    `;
    listCont.appendChild(card);
  });


  openModal('lowStockModalOverlay');
}

/* ─────────────────────────  PRODUCT CRUD  ──────────────────── */

function openAddModal() {
  editingId = null;
  document.getElementById('modalTitle').innerHTML = '<i class="fas fa-plus"></i> Add New Product';
  document.getElementById('saveBtn').textContent = 'Add Product';
  document.getElementById('productForm').reset();
  document.getElementById('imgPreview').innerHTML = '<span class="preview-placeholder">No image selected</span>';
  openModal('productModalOverlay');
}

function openEditModal(productId) {
  const p = products.find(x => x.id === productId);
  if (!p) return;
  editingId = productId;
  document.getElementById('modalTitle').innerHTML = '<i class="fas fa-pen-to-square"></i> Edit Product';
  document.getElementById('saveBtn').textContent = 'Save Changes';

  document.getElementById('f_name').value = p.name;
  document.getElementById('f_category').value = p.category;
  document.getElementById('f_price').value = p.price;
  document.getElementById('f_mrp').value = p.mrp || '';
  document.getElementById('f_qty').value = p.qty;
  document.getElementById('f_unit').value = p.unit || '';
  document.getElementById('f_image').value = p.image || '';
  document.getElementById('f_desc').value = p.desc || '';

  // Update Preview
  const preview = document.getElementById('imgPreview');
  if (p.image) {
    preview.innerHTML = `<img src="${p.image}" alt="Preview">`;
  } else {
    preview.innerHTML = `<span class="preview-placeholder">No image selected</span>`;
  }

  openModal('productModalOverlay');

}

function handleImageSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (file.size > 2 * 1024 * 1024) { // 2MB limit
    showToast('Image too large (Max 2MB)', 'error');
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    document.getElementById('f_image').value = dataUrl;
    const preview = document.getElementById('imgPreview');
    preview.innerHTML = `<img src="${dataUrl}" alt="Preview">`;
    showToast('<i class="fas fa-image"></i> Local image loaded!', 'success');
  };
  reader.readAsDataURL(file);
}

function updatePreviewFromUrl(url) {
  const preview = document.getElementById('imgPreview');
  if (url.trim()) {
    preview.innerHTML = `<img src="${url}" alt="Preview" onerror="this.parentElement.innerHTML='<span class=\'preview-placeholder\'>Invalid URL</span>'">`;
  } else {
    preview.innerHTML = `<span class="preview-placeholder">No image selected</span>`;
  }
}

function saveProduct(e) {
  e.preventDefault();

  const name = document.getElementById('f_name').value.trim();
  const cat = document.getElementById('f_category').value;
  const price = parseFloat(document.getElementById('f_price').value);
  const mrp = parseFloat(document.getElementById('f_mrp').value) || price;
  const qty = parseInt(document.getElementById('f_qty').value);
  const unit = document.getElementById('f_unit').value.trim();
  const desc = document.getElementById('f_desc').value.trim();
  const image = document.getElementById('f_image').value.trim() || 'cat_groceries.png';

  if (!name || !cat || isNaN(price) || isNaN(qty)) {
    showToast('Please fill in all required fields.', 'error'); return;
  }


  if (editingId !== null) {
    // Edit existing
    const p = products.find(x => x.id === editingId);
    if (p) {
      if (cart[editingId] && qty < cart[editingId].qty) {
        showToast('Cannot set qty below cart-locked quantity.', 'error'); return;
      }
      p.name = name; p.category = cat; p.price = price; p.mrp = mrp;
      p.qty = qty; p.unit = unit; p.image = image; p.desc = desc;

      supabaseClient.from('products').update({
        name, category: cat, price, mrp, qty, unit, image, description: desc
      }).eq('id', editingId).then(({ error }) => {
        if (error) console.error('Supabase Update Error:', error);
        else showToast(`<i class="fas fa-circle-check"></i> "${name}" updated!`, 'success');
      });
    }
  } else {
    // Add new
    const newProduct = { name, category: cat, price, mrp, qty, unit, image, description: desc };
    supabaseClient.from('products').insert([newProduct]).select().then(({ data, error }) => {
      if (error) {
        console.error('Supabase Insert Error:', error);
        showToast('Error adding product to database.', 'error');
      } else if (data && data[0]) {
        products.push(data[0]);
        renderProducts();
        renderAdminTable();
        updateStats();
        showToast(`<i class="fas fa-circle-check"></i> "${name}" added to inventory!`, 'success');
      }
    });
  }

  closeModal('productModalOverlay');
  renderProducts();
  renderAdminTable();
  updateStats();

  // exitToLanding(); // Remove redirection to landing
}

function openDeleteModal(productId) {
  const p = products.find(x => x.id === productId);
  if (!p) return;
  deletingId = productId;
  document.getElementById('deleteMsg').textContent =
    `Remove "${p.name}" from inventory? This cannot be undone.`;
  document.getElementById('confirmDeleteBtn').onclick = confirmDelete;
  openModal('deleteModalOverlay');
}

async function confirmDelete() {
  if (deletingId === null) return;
  const targetId = deletingId; // Cache for safety
  const p = products.find(x => x.id === targetId);
  
  if (cart[targetId]) {
    clearInterval(lockTimers[targetId]);
    delete lockTimers[targetId];
    delete cart[targetId];
    updateCartBadge();
  }

  try {
    const { data, error } = await supabaseClient.from('products').delete().eq('id', targetId).select();
    if (error) throw error;

    if (!data || data.length === 0) {
      throw new Error('Product not found or permission denied in database.');
    }

    products = products.filter(x => x.id !== targetId);
    showToast(`<i class="fas fa-trash-can"></i> "${p ? p.name : 'Product'}" removed from database.`, 'warn');
    
    renderProducts();
    renderAdminTable();
    updateStats();
    closeModal('deleteModalOverlay');
    deletingId = null;

  } catch (err) {
    console.error('Supabase Product Delete Error:', err);
    if (err.code === '42501') {
      alert('PERMISSION DENIED: Run the SQL script in walkthrough.md to enable product deletions.');
    } else {
      showToast('Error deleting product: ' + err.message, 'error');
    }
    // No local filter on catch, so it "reappears" correctly as current state
  }
}

/* ─────────────────────────  ADMIN PANEL  ───────────────────── */


/* ─────────────────────────  ADMIN LOGIN  ───────────────────── */



function attemptLogin() {
  const user = document.getElementById('loginUser').value.trim();
  const pass = document.getElementById('loginPass').value.trim();

  if (user === 'admin' && pass === 'admin') {
    closeModal('loginModalOverlay');
    showToast('<i class="fas fa-key"></i> Welcome back, Admin!', 'success');
    proceedToAdmin();
  } else {
    showToast('<i class="fas fa-circle-xmark"></i> Invalid credentials. Try again.', 'error');
    // Shake effect for login modal
    const modal = document.querySelector('.login-modal');
    if (modal) {
      modal.classList.add('shake');
      setTimeout(() => modal.classList.remove('shake'), 400);
    }
  }
}


function adminSignOut() {
  closeModal('adminModalOverlay');
  exitToLanding();
  showToast('<i class="fas fa-right-from-bracket"></i> Signed out successfully', 'info');
}

function toggleAdminModal() {
  showAdminPanel();
}


function renderAdminTable() {
  const tbody = document.getElementById('adminTableBody');
  if (!tbody) return;
  tbody.innerHTML = products.map(p => {
    const pill = p.qty === 0 ? 'out' : p.qty < LOW_STOCK_THRESHOLD ? 'low' : 'ok';
    const label = p.qty === 0 ? 'Out' : p.qty < LOW_STOCK_THRESHOLD ? `Low (${p.qty})` : `OK (${p.qty})`;
    return `
      <tr>
        <td>${p.name} <small style="display:block;color:var(--text3);font-size:0.75rem">${p.category}</small></td>
        <td>₹${p.price}</td>
        <td>${p.qty} ${p.unit || ''}</td>
        <td><span class="status-pill ${pill}">${label}</span></td>
        <td>
          <div class="admin-actions-cell">
            <button class="btn-edit-sm" onclick="openEditModal(${p.id})">
              <i class="fas fa-pen"></i>
            </button>
            <button class="btn-del-sm" onclick="openDeleteModal(${p.id})">
              <i class="fas fa-trash-can"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}


function renderAlerts() {
  const el = document.getElementById('alertsList');
  if (!el) return;
  const lowItems = products.filter(p => p.qty >= 0 && p.qty < LOW_STOCK_THRESHOLD);
  if (!lowItems.length) {
    el.innerHTML = '<p style="color:var(--text3);font-size:.88rem">No low-stock items right now <i class="fas fa-circle-check"></i></p>';
    return;
  }
  el.innerHTML = lowItems.map(p => `
    <div class="alert-item">
      <div class="alert-item-info">
        <div class="alert-item-name">${p.name}</div>
        <div class="alert-item-cat">${p.category} · ${p.unit || ''}</div>
      </div>
      <div class="alert-item-qty">${p.qty} left</div>
    </div>
  `).join('');
}

function populateRefillDropdown() {
  const sel = document.getElementById('r_product');
  if (!sel) return;
  sel.innerHTML = products.map(p => `<option value="${p.id}">${p.name} (${p.unit})</option>`).join('');
}


function logRefill() {
  const adminId = document.getElementById('r_adminId').value.trim() || 'ADM-000';
  const pid = parseInt(document.getElementById('r_product').value);
  const qty = parseInt(document.getElementById('r_qty').value);

  if (!pid || isNaN(qty) || qty <= 0) {
    showToast('Enter valid quantity to refill.', 'error'); return;
  }

  const p = products.find(x => x.id === pid);
  if (!p) return;
  p.qty += qty;

  supabaseClient.from('products').update({ qty: p.qty }).eq('id', pid).then(({ error }) => {
    if (error) console.error('Supabase Update Error:', error);
  });

  const entry = {
    admin_id: adminId,
    product_id: pid,
    product_name: p.name,
    qty_added: qty
  };

  supabaseClient.from('refill_log').insert([entry]).then(({ error }) => {
    if (error) console.error('Supabase Log Error:', error);
    loadData(); // Re-fetch to update logs
  });

  document.getElementById('r_qty').value = '';
  renderAdminTable();
  renderAlerts();
  renderProducts();
  showToast(`<i class="fas fa-boxes-stacked"></i> Refill logged: +${qty} units of ${p.name}`, 'success');
}

function renderRefillLogUI() {
    const tbody = document.getElementById('refillLog');
    if (!tbody) return;
    tbody.innerHTML = refillLog.map(r => `
      <tr>
        <td>${r.ts || new Date(r.logged_at).toLocaleString('en-IN')}</td>
        <td>${r.adminId || r.admin_id}</td>
        <td>${r.product || r.product_name}</td>
        <td>+${r.qty || r.qty_added}</td>
      </tr>
    `).join('');
}

function switchAdminTab(tab, btn) {
  document.querySelectorAll('.atab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.atab-content').forEach(el => el.classList.add('hidden'));
  document.getElementById(`atab_${tab}`).classList.remove('hidden');
  if (tab === 'refill') renderRefillLogUI();
  if (tab === 'orders') renderAdminOrders();
  if (tab === 'orderhistory') renderAdminOrderHistory();
}

async function renderAdminOrders() {
  const container = document.getElementById('adminOrdersList');
  if (!container) return;
  
  container.innerHTML = `<div style="text-align:center;padding:2rem;"><i class="fas fa-spinner fa-spin fa-2x"></i><p>Loading orders...</p></div>`;

  const { data: orders, error: orderErr } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false }).limit(50);
  
  if (orderErr) {
    console.error('Supabase Admin Orders Error:', orderErr);
    container.innerHTML = `<div class="error-state">Failed to load admin orders.</div>`;
    return;
  }

  if (!orders || orders.length === 0) {
    container.innerHTML = `<div class="empty-state">No orders placed yet.</div>`;
    return;
  }

  const orderIds = orders.map(o => o.id);
  const { data: items, error: itemErr } = await supabaseClient.from('order_items').select('*').in('order_id', orderIds);

  if (itemErr) {
    console.warn('Could not fetch items for all orders:', itemErr);
  }

  container.innerHTML = orders.map(o => {
    const orderItems = items ? items.filter(i => i.order_id === o.id) : [];
    const itemStrings = orderItems.map(i => `${i.product_name} × ${i.qty}`);
    
    return `
      <div class="order-card-admin">
        <div class="oca-header">
          <div class="oca-id"><i class="fas fa-hashtag"></i> ${o.id}</div>
          <div class="oca-date"><i class="far fa-calendar-alt"></i> ${new Date(o.created_at).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}</div>
        </div>
        <div class="oca-body">
          <div class="oca-info">
            <div><strong>Customer</strong> ${o.customer_name || 'N/A'}</div>
            <div><strong>Phone</strong> ${o.customer_phone || 'N/A'}</div>
            <div><strong>Address</strong> ${o.address || 'N/A'}</div>
          </div>
          <div class="oca-items">
            <div style="font-weight:700;margin-bottom:0.5rem;color:var(--accent-l);font-size:0.75rem;text-transform:uppercase;letter-spacing:0.05em;">Order Items</div>
            ${itemStrings.map(it => `<div><i class="fas fa-caret-right" style="color:var(--accent);margin-right:0.5rem;"></i>${it}</div>`).join('')}
          </div>
        </div>
        <div class="oca-footer">
          <div class="oca-method"><i class="fas fa-wallet" style="margin-right:0.5rem;"></i>${o.payment_method}</div>
          <div class="oca-total">₹${o.total.toLocaleString('en-IN')}</div>
        </div>
         <div class="oh-admin-actions" style="margin-top: 1.5rem; display: flex; gap: 1rem; border-top: 1.5px solid var(--border); padding-top: 1.25rem;">
            ${(o.status === 'Delivered' || o.status === 'delivered')
              ? `<button class="btn-primary" disabled style="flex:1; padding: 0.8rem 1.25rem; font-size: 0.85rem; background: #10b981; cursor: default; border: none;">
                  <i class="fas fa-circle-check"></i> Delivered
                 </button>`
              : `<button class="btn-primary" onclick="adminDeliverOrder('${o.id}')" style="flex:1; padding: 0.8rem 1.25rem; font-size: 0.85rem;">
                  <i class="fas fa-truck-fast"></i> Delivery & Submit
                 </button>`
            }
            <button class="btn-danger" onclick="adminDeleteOrder('${o.id}', this)" style="flex:1; padding: 0.8rem 1.25rem; font-size: 0.85rem;">
              <i class="fas fa-trash-can"></i> Delete Order
            </button>
         </div>
      </div>
    `;
  }).join('');
}

async function renderAdminOrderHistory() {
  const container = document.getElementById('adminOrderHistoryTable');
  if (!container) return;

  const { data: orders, error } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false });
  
  if (error) {
    container.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--danger);">Error: ${error.message}</td></tr>`;
    return;
  }

  if (!orders || orders.length === 0) {
    container.innerHTML = `<tr><td colspan="6" style="text-align:center;">No history available.</td></tr>`;
    return;
  }

  container.innerHTML = orders.map(o => `
    <tr>
      <td><code style="color:var(--accent); font-weight:700;">${o.id}</code></td>
      <td>${new Date(o.created_at).toLocaleDateString()}</td>
      <td>${o.customer_name || 'N/A'}</td>
      <td style="font-weight:700;">₹${o.total.toLocaleString('en-IN')}</td>
      <td>
        <span class="status-pill ${o.status.toLowerCase() === 'delivered' ? 'ok' : 'low'}" 
              ${o.status.toLowerCase() !== 'delivered' ? `onclick="adminDeliverOrder('${o.id}')" style="cursor:pointer;" title="Click to mark as Delivered"` : ''}>
          ${o.status}
        </span>
      </td>
      <td>
        <div class="admin-actions-cell">
           ${o.status !== 'Delivered' 
             ? `<button class="btn-edit-sm" onclick="adminDeliverOrder('${o.id}')" title="Mark Delivered"><i class="fas fa-truck"></i></button>`
             : `<span style="color:#10b981;"><i class="fas fa-check-double"></i></span>`
           }
           <button class="btn-del-sm" onclick="adminDeleteOrder('${o.id}', this)" title="Delete"><i class="fas fa-trash-can"></i></button>
        </div>
      </td>
    </tr>
  `).join('');
}

async function adminDeliverOrder(orderId) {
  const cleanId = orderId.trim();
  console.log('Attempting to deliver order with ID:', cleanId);
  
  const resp = await supabaseClient.from('orders').update({ status: 'Delivered' }).eq('id', cleanId).select();
  console.log('Supabase Update Response:', resp);
  const { data, error } = resp;
  
  if (error) {
    console.error('Supabase Update Error:', error);
    if (error.code === '42501') {
      alert('PERMISSION DENIED: You must run the SQL script in your Supabase Dashboard to enable the "Deliver" button. Code is in walkthrough.md');
    } else {
      showToast(`Error: ${error.message}`, 'error');
    }
    return;
  }

  if (!data || data.length === 0) {
    showToast(`Order ${cleanId} not found in database.`, 'error');
    return;
  }

  showToast(`<i class="fas fa-truck"></i> Order ${cleanId} marked as Delivered!`, 'success');
  
  await renderAdminOrders();
  await renderAdminOrderHistory(); // Refresh history tab too
  
  const historyModal = document.getElementById('orderHistoryOverlay');
  if (historyModal && historyModal.classList.contains('active')) {
    await renderOrderHistory();
  }
}

async function adminDeleteOrder(orderId, btn) {
  const cleanId = orderId.trim();
  if (!confirm(`Permanently delete order ${cleanId}?`)) {
    // If they cancel, we shouldn't have removed the card, but let's be safe
    return;
  }

  // ─── OPTIMISTIC: Remove the card from the DOM immediately ───
  const card = btn.closest('.order-card-admin') || btn.closest('tr'); // Support both card and table row
  if (card) card.style.opacity = '0.5'; // Fade instead of remove for better failure handling

  try {
    console.log('Attempting to delete order:', cleanId);
    
    // 1. Delete items first (though cascade usually handles it, being explicit is safer)
    const { error: itemsError } = await supabaseClient.from('order_items').delete().eq('order_id', cleanId);
    if (itemsError) throw itemsError;

    // 2. Delete main order
    const { data, error: orderError } = await supabaseClient.from('orders').delete().eq('id', cleanId).select();
    if (orderError) throw orderError;

    if (!data || data.length === 0) {
      throw new Error(`Order ${cleanId} not found or permission denied in database.`);
    }

    showToast(`<i class="fas fa-trash-can"></i> Order removed permanently.`, 'warn');

    // Refresh tabs
    await renderAdminOrders();
    await renderAdminOrderHistory();

    const historyModal = document.getElementById('orderHistoryOverlay');
    if (historyModal && historyModal.classList.contains('active')) {
      await renderOrderHistory();
    }

  } catch (error) {
    console.error('Delete Error:', error);

    // ─── ROLLBACK: Re-fetch and restore both potential views ───
    await renderAdminOrders();
    await renderAdminOrderHistory();

    if (error.code === '42501') {
      alert('PERMISSION DENIED: Run the SQL script in walkthrough.md to enable deletions.');
    } else {
      showToast(`Delete failed: ${error.message}`, 'error');
    }
  }
}

/* ─────────────────────────  MODALS  ────────────────────────── */

function openModal(id) {
  document.getElementById(id).classList.add('active');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('active');
}

// Close modals on overlay click (except admin panel - it stays open)
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => {
    if (e.target === overlay && overlay.id !== 'adminModalOverlay') {
      overlay.classList.remove('active');
    }
  });
});

/* ─────────────────────────  TOAST  ─────────────────────────── */

let toastTimer = null;

function showToast(msg, type = '') {
  const el = document.getElementById('toast');
  el.innerHTML = msg;
  el.className = `toast${type ? ' ' + type : ''} show`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.className = 'toast', 3000);
}

/* ─────────────────────────  MOBILE MENU ──────────────────────── */

function toggleMobileMenu() {
  const drawer = document.getElementById('mobileDrawerOverlay');
  if (drawer) drawer.classList.toggle('active');
}

function filterMobileProducts(val) {
  const mainSearch = document.getElementById('searchInput');
  if (mainSearch) {
    mainSearch.value = val;
    filterProducts();
  }
}

/* ─────────────────────────  ORDER HISTORY  ──────────────────── */

function openOrderHistoryModal() {
  renderOrderHistory();
  openModal('orderHistoryOverlay');
}

function closeOrderHistoryModal() {
  closeModal('orderHistoryOverlay');
}

async function renderOrderHistory() {
  const container = document.getElementById('orderHistoryList');
  if (!container) return;

  container.innerHTML = `<div style="text-align:center;padding:2rem;"><i class="fas fa-spinner fa-spin fa-2x"></i><p>Fetching history...</p></div>`;

  const { data: orders, error: orderErr } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false }).limit(20);
  
  if (orderErr) {
    console.error('Order History Fetch Error:', orderErr);
    container.innerHTML = `<div class="error-state">Error loading history.</div>`;
    return;
  }

  if (!orders || orders.length === 0) {
    container.innerHTML = `<div class="empty-state">No orders yet.</div>`;
    return;
  }

  const orderIds = orders.map(o => o.id);
  const { data: items, error: itemErr } = await supabaseClient.from('order_items').select('*').in('order_id', orderIds);

  container.innerHTML = orders.map(o => {
    const orderItems = items ? items.filter(i => i.order_id === o.id) : [];
    const itemStrings = orderItems.map(i => `${i.product_name} × ${i.qty}`);

    return `
      <div class="oh-item">
        <div class="oh-header">
          <span class="oh-id"><i class="fas fa-receipt"></i> ${o.id}</span>
          <span class="oh-date">${new Date(o.created_at).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}</span>
        </div>
        <div class="oh-items">${itemStrings.join(', ')}</div>
        <div class="oh-footer">
          <span class="oh-method"><i class="fas fa-credit-card"></i> ${o.payment_method}</span>
          <span class="oh-total">₹${o.total.toLocaleString('en-IN')}</span>
        </div>
        <div style="margin-top:0.75rem; display: flex; justify-content: flex-end;">
          ${(o.status === 'Delivered' || o.status === 'delivered')
            ? `<span class="oh-delivered-badge"><i class="fas fa-circle-check"></i> Delivered</span>`
            : `<span class="oh-processing-badge"><i class="fas fa-clock"></i> Ordered</span>`
          }
        </div>
      </div>
    `;
  }).join('');
}

// Start sequence
loadData();
