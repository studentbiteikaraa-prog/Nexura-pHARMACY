// Concept A: Premium Clinical — Interactive Prototype (15 Modules, EN/UR RTL, PKR)
const urlParams = new URLSearchParams(window.location.search);
const state = {
  lang: urlParams.get('lang') || 'en',
  view: urlParams.get('view') || 'admin-dashboard',
  search: '',
  filter: 'ALL',
  cart: [
    { id: 1, name: 'Augmentin 625mg', unit: 'Strip', qty: 2, price: 420, batch: 'AUG-2609 (FEFO)' },
    { id: 2, name: 'Panadol 500mg', unit: 'Strip', qty: 3, price: 45, batch: 'PAN-2701 (FEFO)' }
  ]
};

const i18n = {
  en: {
    brandName: 'Al-Shifa Clinical ERP', conceptLabel: 'Concept A · Premium Clinical',
    branchName: 'Main Branch · Lahore', openPos: 'Open POS'
  },
  ur: {
    brandName: 'الشفاء کلینیکل ای آر پی', conceptLabel: 'تصور اے · پریمیم کلینیکل',
    branchName: 'مرکزی برانچ · لاہور', openPos: 'پی او ایس کھولیں'
  }
};

const navItems = [
  { group: 'Overview', id: 'admin-dashboard', label: 'Admin Dashboard', labelUr: 'ایڈمن ڈیش بورڈ' },
  { group: 'Overview', id: 'cashier-dashboard', label: 'Cashier Dashboard', labelUr: 'کیشیئر ڈیش بورڈ' },
  { group: 'Operations', id: 'pos', label: 'Pharmacy POS', labelUr: 'فارمیسی پی او ایس' },
  { group: 'Operations', id: 'inventory', label: 'Medicine Inventory', labelUr: 'ادویات کا اسٹاک' },
  { group: 'Operations', id: 'batches', label: 'Batch Management', labelUr: 'بیچ مینجمنٹ' },
  { group: 'Operations', id: 'expiry', label: 'Expiry Management', labelUr: 'ایکسپائری مینجمنٹ' },
  { group: 'Procurement', id: 'purchases', label: 'Purchase Management', labelUr: 'خریداری' },
  { group: 'Procurement', id: 'suppliers', label: 'Supplier Management', labelUr: 'سپلائرز' },
  { group: 'Procurement', id: 'customers', label: 'Customer Management', labelUr: 'کسٹمرز' },
  { group: 'HR & Finance', id: 'attendance', label: 'Attendance', labelUr: 'حاضری' },
  { group: 'HR & Finance', id: 'payroll', label: 'Payroll', labelUr: 'تنخواہیں' },
  { group: 'HR & Finance', id: 'expenses', label: 'Expenses', labelUr: 'اخراجات' },
  { group: 'HR & Finance', id: 'accounts', label: 'Accounts & Cashbook', labelUr: 'اکاؤنٹس' },
  { group: 'System', id: 'reports', label: 'Analytics & Reports', labelUr: 'رپورٹس' },
  { group: 'System', id: 'settings', label: 'Settings', labelUr: 'ترتیبات' }
];

const medicines = [
  { id: 1, name: 'Augmentin 625mg', generic: 'Co-Amoxiclav', cat: 'Antibiotic', mfg: 'GSK Pakistan', stock: 240, unit: 'Tabs', price: 420, pack: 'Strip (6s)' },
  { id: 2, name: 'Panadol 500mg', generic: 'Paracetamol', cat: 'Analgesic', mfg: 'GSK Pakistan', stock: 1200, unit: 'Tabs', price: 45, pack: 'Strip (10s)' },
  { id: 3, name: 'Risek 20mg', generic: 'Omeprazole', cat: 'Gastro', mfg: 'Getz Pharma', stock: 180, unit: 'Caps', price: 310, pack: 'Strip (14s)' },
  { id: 4, name: 'Glucophage 500mg', generic: 'Metformin', cat: 'Diabetes', mfg: 'Merck', stock: 95, unit: 'Tabs', price: 165, pack: 'Strip (10s)' },
  { id: 5, name: 'Brufen 400mg', generic: 'Ibuprofen', cat: 'Analgesic', mfg: 'Abbott', stock: 40, unit: 'Tabs', price: 90, pack: 'Strip (10s)' }
];

const batches = [
  { batch: 'AUG-2609', med: 'Augmentin 625mg', exp: '2027-03-15', cost: 340, mrp: 420, qty: 120, status: 'OK' },
  { batch: 'PAN-2701', med: 'Panadol 500mg', exp: '2027-08-20', cost: 35, mrp: 45, qty: 1200, status: 'OK' },
  { batch: 'RSK-2601', med: 'Risek 20mg', exp: '2027-01-10', cost: 245, mrp: 310, qty: 60, status: 'NEAR' },
  { batch: 'BRF-2511', med: 'Brufen 400mg', exp: '2026-11-30', cost: 68, mrp: 90, qty: 40, status: 'EXPIRED' }
];

const pkr = (n) => `Rs. ${Number(n).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function renderNav() {
  const nav = document.getElementById('sidebarNav');
  let lastGroup = '';
  nav.innerHTML = navItems.map(item => {
    const grp = item.group !== lastGroup ? `<div class="nav-group">${item.group}</div>` : '';
    lastGroup = item.group;
    const lbl = state.lang === 'ur' ? item.labelUr : item.label;
    return `${grp}<button class="nav-item ${state.view === item.id ? 'active' : ''}" onclick="setView('${item.id}')">${lbl}</button>`;
  }).join('');
}

window.setView = (v) => { state.view = v; state.search = ''; state.filter = 'ALL'; render(); };
window.addToCart = (id) => {
  const m = medicines.find(x => x.id === id);
  const existing = state.cart.find(c => c.id === id);
  if (existing) existing.qty += 1;
  else state.cart.push({ id: m.id, name: m.name, unit: m.pack, qty: 1, price: m.price, batch: 'FEFO-AUTO' });
  render();
};
window.updateQty = (id, delta) => {
  const item = state.cart.find(c => c.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) state.cart = state.cart.filter(c => c.id !== id);
  render();
};

function renderChartSvg() {
  const pts = [42, 58, 51, 69, 74, 88, 95];
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const bars = pts.map((v, i) => {
    const x = 30 + i * 65;
    const h = v * 1.6;
    const y = 180 - h;
    return `<rect x="${x}" y="${y}" width="36" height="${h}" rx="4" fill="#0d9488" opacity="0.88"></rect>
            <text x="${x + 18}" y="198" text-anchor="middle" font-size="11" fill="#64748b">${days[i]}</text>`;
  }).join('');
  return `<svg class="chart-box" viewBox="0 0 500 210">${bars}</svg>`;
}

function renderView() {
  const el = document.getElementById('mainContent');
  const v = state.view;

  if (v === 'admin-dashboard') {
    el.innerHTML = `
      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Today's Sales</div><div class="kpi-val">${pkr(184500)}</div><div class="kpi-meta">+12.4% vs yesterday</div></div>
        <div class="card"><div class="kpi-label">Gross Profit (Actual Cost)</div><div class="kpi-val">${pkr(41200)}</div><div class="kpi-meta">22.3% Margin</div></div>
        <div class="card"><div class="kpi-label">Expiring Within 30 Days</div><div class="kpi-val">3 Batches</div><div class="kpi-meta" style="color:var(--warning)">Action required</div></div>
        <div class="card"><div class="kpi-label">Net Profit (MTD)</div><div class="kpi-val">${pkr(612400)}</div><div class="kpi-meta">After OpEx & Payroll</div></div>
      </div>
      <div class="grid-2">
        <div class="card"><h3 style="margin-bottom:10px;color:var(--navy)">Weekly Sales Trend (PKR)</h3>${renderChartSvg()}</div>
        <div class="card"><h3 style="margin-bottom:10px;color:var(--navy)">Critical Alerts</h3>
          <div class="cart-row"><span>Brufen 400mg (BRF-2511)</span><span class="badge badge-bad">Expired</span></div>
          <div class="cart-row"><span>Risek 20mg (RSK-2601)</span><span class="badge badge-warn">Expiring &lt; 30d</span></div>
          <div class="cart-row"><span>Glucophage 500mg</span><span class="badge badge-warn">Low Stock (95)</span></div>
        </div>
      </div>`;
    return;
  }

  if (v === 'cashier-dashboard') {
    el.innerHTML = `
      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Shift Sales (Cashier: Bilal)</div><div class="kpi-val">${pkr(62400)}</div><div class="kpi-meta">38 Invoices</div></div>
        <div class="card"><div class="kpi-label">Cash in Drawer</div><div class="kpi-val">${pkr(48200)}</div><div class="kpi-meta">Opening: ${pkr(10000)}</div></div>
        <div class="card"><div class="kpi-label">Card / JazzCash</div><div class="kpi-val">${pkr(24200)}</div><div class="kpi-meta">Reconciled</div></div>
      </div>
      <div class="card"><h3 style="margin-bottom:10px">Recent Shift Invoices</h3>
        <div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Time</th><th>Customer</th><th>Method</th><th>Total</th></tr></thead>
        <tbody><tr><td>INV-2026-1042</td><td>20:32</td><td>Walk-in</td><td>Cash</td><td>${pkr(975)}</td></tr>
        <tr><td>INV-2026-1041</td><td>20:15</td><td>Tariq Mahmood</td><td>Card</td><td>${pkr(2450)}</td></tr></tbody></table></div>
      </div>`;
    return;
  }

  if (v === 'pos') {
    const filtered = medicines.filter(m => m.name.toLowerCase().includes(state.search.toLowerCase()));
    const subtotal = state.cart.reduce((s, c) => s + c.qty * c.price, 0);
    el.innerHTML = `
      <div class="pos-grid">
        <div class="card">
          <div class="toolbar">
            <input class="input" style="flex:1" placeholder="Scan Barcode / Search Medicine (e.g. Panadol)..." value="${state.search}" oninput="state.search=this.value;renderView()" />
          </div>
          <div class="pos-items">
            ${filtered.map(m => `<div class="pos-item-card" onclick="addToCart(${m.id})">
              <div style="font-weight:600;color:var(--navy)">${m.name}</div>
              <div style="font-size:11px;color:var(--text-muted)">${m.generic} · ${m.pack}</div>
              <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center">
                <span style="font-weight:700;color:var(--teal)">${pkr(m.price)}</span>
                <span class="badge badge-info">Stock: ${m.stock}</span>
              </div>
            </div>`).join('')}
          </div>
        </div>
        <div class="card">
          <h3 style="margin-bottom:10px;color:var(--navy)">Current Bill (FEFO Auto-Allocated)</h3>
          ${state.cart.map(c => `<div class="cart-row">
            <div><div style="font-weight:600">${c.name}</div><div style="font-size:11px;color:var(--text-muted)">${c.batch} · ${pkr(c.price)}</div></div>
            <div style="display:flex;align-items:center;gap:6px">
              <button class="btn" onclick="updateQty(${c.id},-1)">-</button>
              <span>${c.qty}</span>
              <button class="btn" onclick="updateQty(${c.id},1)">+</button>
            </div>
          </div>`).join('')}
          <div class="summary-line" style="margin-top:12px"><span>Subtotal</span><span>${pkr(subtotal)}</span></div>
          <div class="summary-line"><span>Discount</span><span>${pkr(0)}</span></div>
          <div class="summary-line summary-total"><span>Total Payable</span><span>${pkr(subtotal)}</span></div>
          <button class="btn btn-teal" style="width:100%;margin-top:12px;padding:10px" onclick="alert('Invoice finalized & FEFO stock deducted!')">Complete Sale & Print Receipt</button>
        </div>
      </div>`;
    return;
  }

  if (v === 'inventory') {
    const rows = medicines.filter(m => (state.filter === 'ALL' || m.cat === state.filter) && m.name.toLowerCase().includes(state.search.toLowerCase()));
    el.innerHTML = `
      <div class="toolbar">
        <input class="input" placeholder="Search medicine..." value="${state.search}" oninput="state.search=this.value;renderView()" />
        <select class="select" onchange="state.filter=this.value;renderView()">
          <option value="ALL">All Categories</option><option value="Antibiotic">Antibiotic</option><option value="Analgesic">Analgesic</option><option value="Gastro">Gastro</option>
        </select>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Medicine</th><th>Generic</th><th>Category</th><th>Manufacturer</th><th>Computed Stock</th><th>MRP</th></tr></thead>
      <tbody>${rows.map(m => `<tr><td><strong>${m.name}</strong></td><td>${m.generic}</td><td>${m.cat}</td><td>${m.mfg}</td><td>${m.stock} ${m.unit}</td><td>${pkr(m.price)}</td></tr>`).join('')}</tbody></table></div>`;
    return;
  }

  if (v === 'batches' || v === 'expiry') {
    const rows = v === 'expiry' ? batches.filter(b => state.filter === 'ALL' || b.status === state.filter) : batches;
    el.innerHTML = `
      <div class="toolbar">
        <strong>${v === 'expiry' ? 'Expiry Management' : 'Medicine Batch Management'}</strong>
        ${v === 'expiry' ? `<select class="select" onchange="state.filter=this.value;renderView()"><option value="ALL">All</option><option value="EXPIRED">Expired</option><option value="NEAR">Near Expiry</option></select>` : ''}
      </div>
      <div class="table-wrap"><table><thead><tr><th>Batch #</th><th>Medicine</th><th>Expiry Date</th><th>Cost (PKR)</th><th>MRP (PKR)</th><th>Qty</th><th>Status</th></tr></thead>
      <tbody>${rows.map(b => `<tr><td>${b.batch}</td><td>${b.med}</td><td>${b.exp}</td><td>${pkr(b.cost)}</td><td>${pkr(b.mrp)}</td><td>${b.qty}</td>
      <td><span class="badge ${b.status==='OK'?'badge-ok':b.status==='NEAR'?'badge-warn':'badge-bad'}">${b.status}</span></td></tr>`).join('')}</tbody></table></div>`;
    return;
  }

  const genericTables = {
    purchases: ['Purchase Invoices (GRN)', ['GRN #', 'Supplier', 'Date', 'Total', 'Status'], [['GRN-2026-089', 'Muller & Phipps', '2026-12-14', pkr(145000), 'RECEIVED'], ['GRN-2026-088', 'UDL Distribution', '2026-12-10', pkr(82400), 'PARTIAL']]],
    suppliers: ['Suppliers & Payables', ['Supplier', 'Phone', 'NTN', 'Payable Balance'], [['Muller & Phipps Pakistan', '042-35712200', '1234567-8', pkr(145000)], ['UDL Distribution', '042-35881100', '7654321-0', pkr(32400)]]],
    customers: ['Customers & Receivables', ['Customer', 'Phone', 'Credit Limit', 'Receivable'], [['Tariq Mahmood', '0300-4112233', pkr(25000), pkr(4500)], ['Dr.Ayesha Clinic', '0321-9887766', pkr(100000), pkr(18200)]]],
    attendance: ['Daily Attendance', ['Employee', 'Designation', 'Check-In', 'Status'], [['Bilal Ahmed', 'Senior Cashier', '08:55 AM', 'PRESENT'], ['Sanaullah Khan', 'Pharmacist', '09:02 AM', 'PRESENT'], ['Usman Ali', 'Helper', '-', 'ABSENT']]],
    payroll: ['Monthly Payroll (Dec 2026)', ['Employee', 'Basic', 'Allowances', 'Deductions', 'Net Paid'], [['Bilal Ahmed', pkr(45000), pkr(5000), pkr(0), pkr(50000)], ['Sanaullah Khan', pkr(75000), pkr(10000), pkr(2500), pkr(82500)]]],
    expenses: ['Operating Expenses (Excludes Payroll)', ['Date', 'Category', 'Description', 'Account', 'Amount'], [['2026-12-05', 'RENT', 'Shop Rent Dec', 'BANK', pkr(85000)], ['2026-12-12', 'UTILITIES', 'LESCO Bill', 'CASH', pkr(24500)]]],
    accounts: ['Cashbook & Bank Reconciliation', ['Date', 'Account', 'Direction', 'Category', 'Amount'], [['2026-12-16', 'CASH', 'IN', 'SALE', pkr(184500)], ['2026-12-16', 'BANK', 'OUT', 'PAYROLL', pkr(132500)]]],
    reports: ['Profit & Loss Summary (MTD)', ['Line Item', 'Amount (PKR)'], [['Net Sales Revenue', pkr(2450000)], ['Less: Cost of Goods Sold (Actual Batch Cost)', pkr(1610000)], ['Gross Profit', pkr(840000)], ['Less: Operating Expenses', pkr(109500)], ['Less: Payroll Expense', pkr(132500)], ['Net Profit', pkr(598000)]]],
    settings: ['System Settings', ['Setting', 'Current Value'], [['Pharmacy Name', 'Al-Shifa Pharmacy Lahore'], ['Currency', 'PKR (Rs.)'], ['Default Language', 'English / Urdu (RTL)'], ['Expiry Alert Thresholds', '30 / 60 / 90 Days'], ['Date Format', 'YYYY-MM-DD']]]
  };

  const [title, cols, rows] = genericTables[v] || ['Module', ['Info'], [['Ready']]];
  el.innerHTML = `<div class="card"><h3 style="margin-bottom:12px;color:var(--navy)">${title}</h3>
    <div class="table-wrap"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}

function render() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (i18n[state.lang][k]) el.textContent = i18n[state.lang][k];
  });
  const active = navItems.find(n => n.id === state.view);
  document.getElementById('pageTitle').textContent = state.lang === 'ur' ? active.labelUr : active.label;
  renderNav();
  renderView();
}

document.getElementById('langToggle').onclick = () => { state.lang = state.lang === 'en' ? 'ur' : 'en'; render(); };
document.getElementById('quickPosBtn').onclick = () => setView('pos');
render();
