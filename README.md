# FactoryFlow 360

**Smart Order-to-Audit & Production Intelligence System**

A unified web-based platform for small-scale food manufacturing units (murukku, mixture, chips, sweets).  
Connects sales, production, inventory, GST billing and basic auditing in one system.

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

### Unique Features (Working)
1. **Smart Production Planner** – Suggests production quantity based on pending orders vs current stock
2. **Production Waste Intelligence** – Calculates planned vs actual consumption and yield variance with alerts
3. **Product Profitability Analyzer** – Material cost + overhead vs selling price
4. **QR Batch Tracking** – Batch records with manufacturing & expiry dates
5. **Digital Audit Trail** – Login/logout and key transaction logging

---

## Tech Stack

| Layer        | Technology              |
|-------------|-------------------------|
| Frontend    | HTML5, CSS3, Vanilla JS |
| Backend     | Node.js + Express       |
| Database    | SQLite                  |
| Auth        | express-session + bcrypt|
| PDF / Excel | PDFKit, ExcelJS (ready) |

---

## Quick Start

### Requirements
- Node.js 18+ 
- npm

### Setup

```bash
# 1. Install dependencies
npm install

# 2. Seed the database with sample data + benchmark values
node database/seed.js

# 3. Start the server
npm start
```

Open **http://localhost:3000**

### Demo Login Credentials

| Username     | Role                  | Password    |
|-------------|-----------------------|-------------|
| salesman1   | Salesman              | password123 |
| admin1      | Factory Admin         | password123 |
| supervisor1 | Production Supervisor | password123 |
| accountant1 | Accountant / Auditor  | password123 |
| owner1      | Owner                 | password123 |

---

## Project Structure

```
FactoryFlow360/
├── server.js              # Main entry point
├── package.json
├── database/
│   ├── schema.sql         # Full database schema
│   ├── db.js              # SQLite connection helpers
│   ├── seed.js            # Seed data + benchmark scenario
│   └── factoryflow.db     # Created after seed
├── routes/
│   ├── auth.js
│   ├── dashboard.js
│   ├── masters.js
│   ├── production.js
│   ├── sales.js
│   ├── inventory.js
│   ├── payments.js
│   └── reports.js
├── middleware/
│   └── auth.js
├── public/
│   ├── login.html
│   ├── dashboard.html
│   ├── css/style.css
│   └── js/app.js
└── README.md
```

---

## Benchmark Scenario

After seeding, the system contains data that matches the project benchmark:

| Check                        | Expected   |
|-----------------------------|------------|
| Flour closing stock         | 120 kg     |
| Oil closing stock           | 19.5 L     |
| Spice closing stock         | 3.8 kg     |
| Pouch closing               | 306        |
| Carton closing              | 21         |
| Oil consumption variance    | +5%        |
| Retailer A invoice          | ₹7,875     |
| Retailer A outstanding      | ₹3,875     |

View results under **Reports → Benchmark Check** (login as owner or accountant).

---

## Typical Workflow

1. **Salesman** logs in → creates order for a customer  
2. **Admin** approves order → generates GST invoice → dispatches (stock reduces)  
3. **Supervisor** creates production run from BOM → records actual consumption → system calculates variance  
4. **Accountant / Owner** views reports, outstanding, costing and benchmark  

---

## Development Notes

- Stock balances are maintained both as current_stock columns and through the stock_ledger table.
- Every stock movement is linked to a source (purchase / production / sales).
- Posted invoices should be reversed via credit notes (table exists; full UI can be extended).
- Offline order capture and full PWA can be added later using service workers + IndexedDB.
- The costing module uses BOM material cost + 15% overhead approximation. Real labour/energy allocation can be refined.

---

## License

MIT – for educational / internship use.
