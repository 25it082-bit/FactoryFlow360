const express = require('express');
const session = require('express-session');
const path = require('path');
const bodyParser = require('body-parser');
const { initDatabase } = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'factoryflow360-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: { 
    maxAge: 8 * 60 * 60 * 1000, // 8 hours
    httpOnly: true
  }
}));

// Routes
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/dashboard'));
app.use('/', require('./routes/masters'));
app.use('/', require('./routes/production'));
app.use('/', require('./routes/sales'));
app.use('/', require('./routes/inventory'));
app.use('/', require('./routes/payments'));
app.use('/', require('./routes/reports'));

// Dashboard page
app.get('/dashboard', (req, res) => {
  if (!req.session || !req.session.userId) {
    return res.redirect('/login');
  }
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// Default redirect
app.get('/', (req, res) => {
  if (req.session && req.session.userId) {
    return res.redirect('/dashboard');
  }
  res.redirect('/login');
});

// Start server after DB init
async function start() {
  try {
    await initDatabase();
    console.log('Database ready.');
    
    app.listen(PORT, () => {
      console.log('');
      console.log('========================================');
      console.log('  FactoryFlow 360 is running!');
      console.log(`  Open: http://localhost:${PORT}`);
      console.log('========================================');
      console.log('');
      console.log('Test logins (password: password123)');
      console.log('  salesman1 | admin1 | supervisor1');
      console.log('  accountant1 | owner1');
      console.log('');
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
