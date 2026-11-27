const express = require('express');
const bcrypt = require('bcryptjs');
const { getQuery, runQuery } = require('../database/db');
const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session && req.session.userId) {
    return res.redirect('/dashboard');
  }
  res.sendFile('login.html', { root: './public' });
});

router.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    const user = await getQuery(
      `SELECT u.*, r.name as role_name FROM users u 
       JOIN roles r ON u.role_id = r.id 
       WHERE u.username = ? AND u.is_active = 1`,
      [username]
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.fullName = user.full_name;
    req.session.role = user.role_name;

    // Audit log
    await runQuery(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id) VALUES (?, 'LOGIN', 'users', ?)`,
      [user.id, user.id]
    );

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role_name
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error during login' });
  }
});

router.post('/api/logout', (req, res) => {
  const userId = req.session?.userId;
  req.session.destroy(async (err) => {
    if (userId) {
      try {
        await runQuery(
          `INSERT INTO audit_logs (user_id, action, table_name) VALUES (?, 'LOGOUT', 'users')`,
          [userId]
        );
      } catch (e) {}
    }
    res.json({ success: true });
  });
});

router.get('/api/me', async (req, res) => {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const user = await getQuery(
      `SELECT u.id, u.username, u.full_name, u.email, r.name as role 
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?`,
      [req.session.userId]
    );
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
