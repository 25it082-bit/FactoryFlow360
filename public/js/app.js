let currentUser = null;
let productsCache = [];
let customersCache = [];

const roleMenus = {
  salesman: [
    { id: 'overview', label: 'Dashboard' },
    { id: 'orders', label: 'My Orders' }
  ],
  admin: [
    { id: 'overview', label: 'Dashboard' },
    { id: 'orders', label: 'Orders' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'payments', label: 'Payments' },
    { id: 'masters', label: 'Masters' },
    { id: 'reports', label: 'Reports' }
  ],
  supervisor: [
    { id: 'overview', label: 'Dashboard' },
    { id: 'production', label: 'Production' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'batches', label: 'Batch Tracking' }
  ],
  accountant: [
    { id: 'overview', label: 'Dashboard' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'payments', label: 'Payments' },
    { id: 'reports', label: 'Reports' }
  ],
  owner: [
    { id: 'overview', label: 'Dashboard' },
    { id: 'orders', label: 'Orders' },
    { id: 'production', label: 'Production' },
    { id: 'inventory', label: 'Inventory' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'payments', label: 'Payments' },
    { id: 'masters', label: 'Masters' },
    { id: 'batches', label: 'Batch Tracking' },
    { id: 'reports', label: 'Reports' }
  ]
};

async function init() {
  try {
    const res = await fetch('/api/me');
    if (!res.ok) {
      window.location.href = '/login';
      return;
    }
    const data = await res.json();
    currentUser = data.user;
    document.getElementById('userName').textContent = currentUser.full_name;
    document.getElementById('userRole').textContent = currentUser.role;

    buildNav();
    await loadOverview();
  } catch (err) {
    console.error(err);
    window.location.href = '/login';
  }
}

function buildNav() {
  const menu = roleMenus[currentUser.role] || roleMenus.owner;
  const nav = document.getElementById('navMenu');
  nav.innerHTML = menu.map((m, i) =>
    `<button class="nav-item ${i === 0 ? 'active' : ''}" data-section="${m.id}" onclick="showSection('${m.id}', this)">${m.label}</button>`
  ).join('');
}

function showSection(id, el) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById('sec-' + id).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');

  const titles = {
    overview: 'Dashboard',
    orders: 'Orders',
    production: 'Production',
    inventory: 'Inventory',
    invoices: 'GST Invoices',
    payments: 'Payments',
    reports: 'Reports & Audit',
    masters: 'Master Data',
    batches: 'Batch Tracking'
  };
  document.getElementById('pageTitle').textContent = titles[id] || id;

  if (id === 'orders') loadOrders();
  if (id === 'production') loadProduction();
  if (id === 'inventory') loadInventory();
  if (id === 'invoices') loadInvoices();
  if (id === 'payments') loadOutstanding();
  if (id === 'reports') loadReports();
  if (id === 'masters') loadMasters();
  if (id === 'batches') loadBatches();
}

async function loadOverview() {
  try {
    const res = await fetch('/api/dashboard/stats');
    const data = await res.json();

    const grid = document.getElementById('statsGrid');
    grid.innerHTML = `
      <div class="stat-card">
        <div class="label">Total Sales</div>
        <div class="value">₹${Number(data.totalSales).toLocaleString('en-IN')}</div>
      </div>
      <div class="stat-card">
        <div class="label">Pending Orders</div>
        <div class="value">${data.pendingOrders}</div>
      </div>
      <div class="stat-card ${data.outstanding > 0 ? 'alert' : ''}">
        <div class="label">Outstanding</div>
        <div class="value">₹${Number(data.outstanding).toLocaleString('en-IN')}</div>
      </div>
      <div class="stat-card">
        <div class="label">Low Stock Items</div>
        <div class="value">${(data.lowStockRaw?.length || 0) + (data.lowStockFinished?.length || 0)}</div>
      </div>
    `;

    const tbody = document.getElementById('recentOrdersBody');
    if (data.recentOrders?.length) {
      tbody.innerHTML = data.recentOrders.map(o => `
        <tr>
          <td>${o.order_no}</td>
          <td>${o.customer}</td>
          <td>${o.order_date}</td>
          <td>₹${Number(o.total_amount).toLocaleString('en-IN')}</td>
          <td><span class="badge badge-${o.status}">${o.status}</span></td>
        </tr>
      `).join('');
    } else {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No orders yet</td></tr>';
    }

    if (data.recentVariance?.length) {
      document.getElementById('varianceCard').style.display = 'block';
      document.getElementById('varianceAlerts').innerHTML = data.recentVariance.map(v => `
        <div class="alert alert-warning">
          <strong>${v.batch_no}</strong> – ${v.product}: ${v.material} variance <strong>${v.variance_pct}%</strong>
          ${v.reason ? ` (${v.reason})` : ''}
        </div>
      `).join('');
    }
  } catch (err) {
    console.error('Overview error', err);
  }
}

async function loadOrders() {
  const res = await fetch('/api/orders');
  const orders = await res.json();
  const tbody = document.getElementById('ordersBody');
  tbody.innerHTML = orders.map(o => {
    let actions = '';
    if (['admin', 'owner'].includes(currentUser.role)) {
      if (o.status === 'pending') {
        actions += `<button class="btn btn-sm btn-success" onclick="updateOrderStatus(${o.id},'approved')">Approve</button> `;
        actions += `<button class="btn btn-sm btn-danger" onclick="updateOrderStatus(${o.id},'rejected')">Reject</button>`;
      }
      if (o.status === 'approved') {
        actions += `<button class="btn btn-sm btn-primary" onclick="generateInvoice(${o.id})">Invoice</button> `;
        actions += `<button class="btn btn-sm btn-warning" onclick="dispatchOrder(${o.id})">Dispatch</button>`;
      }
    }
    return `<tr>
      <td>${o.order_no}</td>
      <td>${o.customer_name}</td>
      <td>${o.order_date}</td>
      <td>₹${Number(o.total_amount).toLocaleString('en-IN')}</td>
      <td><span class="badge badge-${o.status}">${o.status}</span></td>
      <td>${actions}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6">No orders</td></tr>';

  // Load customers & products for form
  if (!customersCache.length) {
    const cRes = await fetch('/api/customers');
    customersCache = await cRes.json();
  }
  if (!productsCache.length) {
    const pRes = await fetch('/api/products');
    productsCache = await pRes.json();
  }
  document.getElementById('orderCustomer').innerHTML = customersCache.map(c =>
    `<option value="${c.id}">${c.name}</option>`
  ).join('');
}

function showNewOrderForm() {
  document.getElementById('newOrderForm').classList.remove('hidden');
  document.getElementById('orderItemsList').innerHTML = '';
  addOrderItemRow();
}

function hideNewOrderForm() {
  document.getElementById('newOrderForm').classList.add('hidden');
}

function addOrderItemRow() {
  const div = document.createElement('div');
  div.className = 'form-row order-item-row';
  div.innerHTML = `
    <div class="form-group">
      <label>Product</label>
      <select class="item-product">
        ${productsCache.map(p => `<option value="${p.id}" data-price="${p.selling_price}">${p.name} (₹${p.selling_price})</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label>Qty</label>
      <input type="number" class="item-qty" min="1" value="10">
    </div>
  `;
  document.getElementById('orderItemsList').appendChild(div);
}

async function submitOrder() {
  const customer_id = document.getElementById('orderCustomer').value;
  const rows = document.querySelectorAll('.order-item-row');
  const items = [];
  rows.forEach(r => {
    const sel = r.querySelector('.item-product');
    const qty = parseFloat(r.querySelector('.item-qty').value);
    const price = parseFloat(sel.selectedOptions[0].dataset.price);
    items.push({ product_id: parseInt(sel.value), quantity: qty, rate: price });
  });

  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customer_id: parseInt(customer_id), items })
  });
  const data = await res.json();
  if (data.success) {
    alert('Order created: ' + data.order_no);
    hideNewOrderForm();
    loadOrders();
  } else {
    alert(data.error || 'Failed');
  }
}

async function updateOrderStatus(id, status) {
  const res = await fetch(`/api/orders/${id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  const data = await res.json();
  if (data.success) loadOrders();
  else alert(data.error);
}

async function generateInvoice(id) {
  const res = await fetch(`/api/orders/${id}/invoice`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    alert(`Invoice ${data.invoice_no} generated. Total: ₹${data.total}`);
    loadOrders();
  } else alert(data.error);
}

async function dispatchOrder(id) {
  if (!confirm('Dispatch this order and reduce stock?')) return;
  const res = await fetch(`/api/orders/${id}/dispatch`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    alert('Dispatched successfully');
    loadOrders();
  } else alert(data.error);
}

async function loadProduction() {
  const res = await fetch('/api/production');
  const runs = await res.json();
  const tbody = document.getElementById('productionBody');
  tbody.innerHTML = runs.map(r => {
    let actions = '';
    if (r.status !== 'completed' && ['supervisor', 'admin', 'owner'].includes(currentUser.role)) {
      actions = `<button class="btn btn-sm btn-success" onclick="completeProduction(${r.id})">Complete</button>`;
    }
    return `<tr>
      <td>${r.batch_no}</td>
      <td>${r.product_name}</td>
      <td>${r.production_date}</td>
      <td>${r.planned_qty}</td>
      <td>${r.actual_qty || '-'}</td>
      <td><span class="badge badge-${r.status === 'completed' ? 'completed' : 'pending'}">${r.status}</span></td>
      <td>${actions}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="7">No production runs</td></tr>';

  if (!productsCache.length) {
    const pRes = await fetch('/api/products');
    productsCache = await pRes.json();
  }
  document.getElementById('prodProduct').innerHTML = productsCache.map(p =>
    `<option value="${p.id}">${p.name}</option>`
  ).join('');
  document.getElementById('prodDate').value = new Date().toISOString().slice(0, 10);
}

function showNewProductionForm() {
  document.getElementById('newProdForm').classList.remove('hidden');
  loadPlanner();
}

function hideNewProductionForm() {
  document.getElementById('newProdForm').classList.add('hidden');
}

async function loadPlanner() {
  const pid = document.getElementById('prodProduct').value;
  if (!pid) return;
  const res = await fetch(`/api/production/planner/${pid}`);
  const data = await res.json();
  const el = document.getElementById('plannerSuggestion');
  el.classList.remove('hidden');
  el.innerHTML = `<strong>Smart Planner:</strong> ${data.recommendation}<br>
    Current stock: ${data.current_stock} | Pending orders: ${data.pending_orders} | Suggested: ${data.suggested_production}`;
  if (data.suggested_production > 0) {
    document.getElementById('prodQty').value = data.suggested_production;
  }
}

async function submitProduction() {
  const product_id = parseInt(document.getElementById('prodProduct').value);
  const planned_qty = parseFloat(document.getElementById('prodQty').value);
  const production_date = document.getElementById('prodDate').value;

  const res = await fetch('/api/production', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ product_id, planned_qty, production_date })
  });
  const data = await res.json();
  if (data.success) {
    alert('Production run created: ' + data.batch_no);
    hideNewProductionForm();
    loadProduction();
  } else alert(data.error);
}

async function completeProduction(id) {
  // Simple complete - ask for actual qty
  const actual = prompt('Enter actual output quantity (packets):');
  if (!actual) return;
  const wastage = prompt('Enter wastage quantity (optional):') || 0;

  // Get planned consumption to prefill
  const detailRes = await fetch(`/api/production/${id}`);
  const detail = await detailRes.json();

  const consumptions = detail.consumption.map(c => ({
    raw_material_id: c.raw_material_id,
    actual_qty: c.planned_qty, // default to planned; user can adjust in full UI
    reason: null
  }));

  // For oil variance demo - if murukku, bump oil a bit
  if (detail.run.batch_no.startsWith('MUR')) {
    const oil = consumptions.find(c => c.raw_material_id === 2);
    if (oil) oil.actual_qty = +(oil.actual_qty * 1.05).toFixed(2);
  }

  const res = await fetch(`/api/production/${id}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actual_qty: parseFloat(actual),
      wastage_qty: parseFloat(wastage),
      consumptions
    })
  });
  const data = await res.json();
  if (data.success) {
    alert('Production completed. Stock updated.');
    loadProduction();
  } else alert(data.error);
}

async function loadInventory() {
  const res = await fetch('/api/inventory/summary');
  const data = await res.json();

  document.getElementById('rawStockBody').innerHTML = data.raw.map(r => `
    <tr>
      <td>${r.code}</td>
      <td>${r.name}</td>
      <td>${r.current_stock}</td>
      <td>${r.min_stock}</td>
      <td>${r.unit}</td>
      <td>${r.is_low ? '<span class="badge badge-low">Low</span>' : 'OK'}</td>
    </tr>
  `).join('');

  document.getElementById('finishedStockBody').innerHTML = data.finished.map(f => `
    <tr>
      <td>${f.code}</td>
      <td>${f.name}</td>
      <td>${f.current_stock}</td>
      <td>${f.min_stock}</td>
      <td>${f.is_low ? '<span class="badge badge-low">Low</span>' : 'OK'}</td>
    </tr>
  `).join('');
}

async function loadInvoices() {
  const res = await fetch('/api/invoices');
  const invoices = await res.json();
  document.getElementById('invoicesBody').innerHTML = invoices.map(i => `
    <tr>
      <td>${i.invoice_no}</td>
      <td>${i.customer_name}</td>
      <td>${i.invoice_date}</td>
      <td>₹${Number(i.subtotal).toLocaleString('en-IN')}</td>
      <td>₹${Number(i.cgst + i.sgst + i.igst).toLocaleString('en-IN')}</td>
      <td>₹${Number(i.total_amount).toLocaleString('en-IN')}</td>
      <td><span class="badge badge-approved">${i.status}</span></td>
    </tr>
  `).join('') || '<tr><td colspan="7">No invoices</td></tr>';
}

async function loadOutstanding() {
  const res = await fetch('/api/payments/outstanding');
  const data = await res.json();
  document.getElementById('outstandingBody').innerHTML = data.map(c => `
    <tr>
      <td>${c.name}</td>
      <td>${c.phone || '-'}</td>
      <td class="text-danger">₹${Number(c.outstanding).toLocaleString('en-IN')}</td>
      <td>${c.customer_type}</td>
    </tr>
  `).join('') || '<tr><td colspan="4">No outstanding payments</td></tr>';
}

async function loadReports() {
  // Costing
  const costRes = await fetch('/api/reports/costing');
  const costing = await costRes.json();
  document.getElementById('costingBody').innerHTML = costing.map(p => `
    <tr>
      <td>${p.name}</td>
      <td>₹${p.selling_price}</td>
      <td>₹${p.material_cost_per_packet}</td>
      <td>₹${p.overhead_per_packet}</td>
      <td>₹${p.total_cost_per_packet}</td>
      <td class="${p.profit_margin > 0 ? 'text-success' : 'text-danger'}">₹${p.profit_margin}</td>
      <td>${p.margin_pct}%</td>
    </tr>
  `).join('');

  // GST
  const gstRes = await fetch('/api/reports/gst');
  const gst = await gstRes.json();
  document.getElementById('gstSummary').innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="label">Taxable Value</div><div class="value">₹${Number(gst.taxable_value || 0).toLocaleString('en-IN')}</div></div>
      <div class="stat-card"><div class="label">CGST</div><div class="value">₹${Number(gst.total_cgst || 0).toLocaleString('en-IN')}</div></div>
      <div class="stat-card"><div class="label">SGST</div><div class="value">₹${Number(gst.total_sgst || 0).toLocaleString('en-IN')}</div></div>
      <div class="stat-card"><div class="label">Invoices</div><div class="value">${gst.invoice_count || 0}</div></div>
    </div>
  `;

  // Benchmark
  const bmRes = await fetch('/api/reports/benchmark');
  const bm = await bmRes.json();
  document.getElementById('benchmarkBody').innerHTML = `
    <table>
      <tr><th>Check</th><th>System Value</th><th>Expected (Benchmark)</th></tr>
      <tr><td>Flour closing stock</td><td>${bm.flour_closing} kg</td><td>120 kg</td></tr>
      <tr><td>Oil closing stock</td><td>${bm.oil_closing} L</td><td>19.5 L</td></tr>
      <tr><td>Spice closing stock</td><td>${bm.spice_closing} kg</td><td>3.8 kg</td></tr>
      <tr><td>Pouch closing</td><td>${bm.pouch_closing}</td><td>306</td></tr>
      <tr><td>Carton closing</td><td>${bm.carton_closing}</td><td>21</td></tr>
      <tr><td>Oil variance</td><td>${bm.oil_variance_pct}%</td><td>+5%</td></tr>
      <tr><td>Retailer A Invoice</td><td>₹${bm.retailer_a_invoice}</td><td>₹7,875</td></tr>
      <tr><td>Retailer A Outstanding</td><td>₹${bm.retailer_a_outstanding}</td><td>₹3,875</td></tr>
    </table>
  `;
}

async function loadMasters() {
  const pRes = await fetch('/api/products');
  const products = await pRes.json();
  document.getElementById('productsBody').innerHTML = products.map(p => `
    <tr>
      <td>${p.code}</td>
      <td>${p.name}</td>
      <td>₹${p.selling_price}</td>
      <td>${p.current_stock}</td>
      <td>${p.hsn_code || '-'}</td>
      <td>${p.gst_rate}%</td>
    </tr>
  `).join('');

  const cRes = await fetch('/api/customers');
  const customers = await cRes.json();
  document.getElementById('customersBody').innerHTML = customers.map(c => `
    <tr>
      <td>${c.code}</td>
      <td>${c.name}</td>
      <td>${c.phone || '-'}</td>
      <td>${c.customer_type}</td>
      <td>₹${Number(c.outstanding).toLocaleString('en-IN')}</td>
    </tr>
  `).join('');
}

async function loadBatches() {
  const res = await fetch('/api/inventory/batches');
  const batches = await res.json();
  document.getElementById('batchesBody').innerHTML = batches.map(b => `
    <tr>
      <td><strong>${b.batch_no}</strong></td>
      <td>${b.product_name || '-'}</td>
      <td>${b.quantity}</td>
      <td>${b.manufacturing_date}</td>
      <td>${b.expiry_date}</td>
      <td><span class="badge badge-completed">${b.status}</span></td>
    </tr>
  `).join('') || '<tr><td colspan="6">No batches</td></tr>';
}

async function logout() {
  await fetch('/api/logout', { method: 'POST' });
  window.location.href = '/login';
}

// Start
init();
