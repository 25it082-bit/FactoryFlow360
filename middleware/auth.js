const { getQuery } = require('../database/db');

function requireLogin(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  if (req.xhr || req.headers.accept?.indexOf('json') > -1) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return res.redirect('/login');
}

function requireRole(...roles) {
  return async (req, res, next) => {
    if (!req.session || !req.session.userId) {
      if (req.xhr || req.headers.accept?.indexOf('json') > -1) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      return res.redirect('/login');
    }

    try {
      const user = await getQuery(
        `SELECT u.*, r.name as role_name FROM users u 
         JOIN roles r ON u.role_id = r.id 
         WHERE u.id = ? AND u.is_active = 1`,
        [req.session.userId]
      );

      if (!user) {
        req.session.destroy();
        return res.redirect('/login');
      }

      if (roles.length && !roles.includes(user.role_name)) {
        if (req.xhr || req.headers.accept?.indexOf('json') > -1) {
          return res.status(403).json({ error: 'Access denied for this role' });
        }
        return res.status(403).send(`
          <html><body style="font-family:sans-serif;text-align:center;padding:50px">
            <h2>Access Denied</h2>
            <p>You do not have permission to view this page.</p>
            <a href="/dashboard">Back to Dashboard</a>
          </body></html>
        `);
      }

      req.user = user;
      next();
    } catch (err) {
      console.error('Auth middleware error:', err);
      res.status(500).json({ error: 'Server error' });
    }
  };
}

module.exports = { requireLogin, requireRole };
