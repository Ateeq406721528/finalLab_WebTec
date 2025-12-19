module.exports = function checkCartNotEmpty(req, res, next) {
  // Middleware ensures there is at least one item in the session cart.
  // If no cart or empty, redirect back to cart page with a simple message.
  if (!req.session || !req.session.cart || !Array.isArray(req.session.cart.items) || req.session.cart.items.length === 0) {
    return res.redirect('/cart?msg=cart-empty');
  }
  next();
};