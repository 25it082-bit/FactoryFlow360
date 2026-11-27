
# FactoryFlow 360

**Smart Order-to-Audit & Production Intelligence System**

A unified web-based platform for small-scale food manufacturing units (murukku, mixture, chips, sweets). Connects sales, production, inventory, GST billing and basic auditing in one system.

---

## Features Implemented

### Core Modules
- **Authentication & Roles** – Login with role-based access (Salesman, Admin, Supervisor, Accountant, Owner)
- **Master Data** – Products, Customers, Raw Materials, Units, BOM
- **Sales & Orders** – Create orders, approve/reject, generate GST invoice, dispatch
- **Production & BOM** – Create production runs from BOM, record actual consumption, variance calculation
- **Inventory** – Stock ledger for raw materials & finished goods, low-stock indicators
- **Payments** – Outstanding tracking
- **Reports** – Sales, GST summary, costing/profitability, production variance, benchmark check
- **Batch Tracking** – Production batch records with expiry (QR-ready data)

### Unique Features
1. Smart Production Planner
2. Production Waste Intelligence
3. Product Profitability Analyzer
4. QR Batch Tracking
5. Digital Audit Trail

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JS |
| Backend | Node.js + Express |
| Database | SQLite |
| Authentication | express-session + bcrypt |
| PDF / Excel | PDFKit, ExcelJS |

---

## Quick Start

### Requirements
- Node.js 18+
- npm

### Setup

```bash
npm install
node database/seed.js
npm start
```

Open: http://localhost:3000

### Demo Login Credentials

All accounts use password: `password123`

| Username | Role |
|---|---|
| salesman1 | Salesman |
| admin1 | Factory Admin |
| supervisor1 | Production Supervisor |
| accountant1 | Accountant / Auditor |
| owner1 | Owner |

---

## Benchmark Scenario

| Check | Expected |
|---|---|
| Flour closing stock | 120 kg |
| Oil closing stock | 19.5 L |
| Spice closing stock | 3.8 kg |
| Pouch closing | 306 |
| Carton closing | 21 |
| Oil consumption variance | +5% |
| Retailer A invoice | ₹7,875 |
| Retailer A outstanding | ₹3,875 |

View results under **Reports → Benchmark Check**.

---

## Typical Workflow

1. Salesman creates a customer order.
2. Admin approves the order and generates an invoice.
3. Supervisor creates production runs and records material consumption.
4. Accountant or Owner views reports, outstanding payments and costing.

---

## License

MIT – for educational / internship use.
