module.exports = function adminOnly(req, res, next) {
  // Middleware to restrict access to admin users.
  // It accepts either a session-stored user with email 'admin@shop.com' or a query param for quick testing.
  const adminEmail = 'admin@shop.com';
  const userEmail = (req.session && req.session.user && req.session.user.email) || req.query.email;
  if (userEmail && userEmail.toLowerCase() === adminEmail) return next();
  return res.status(403).send('Forbidden - admin only');
};