const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const bodyParser = require('body-parser');

// Use existing Product model from parent project (do not modify original files)
const Product = require('../models/Product');
const Order = require('./models/Order');
const checkCartNotEmpty = require('./middlewares/checkCartNotEmpty');
const adminOnly = require('./middlewares/adminOnly');

const app = express();
const PORT = process.env.PORT || 4001;
const DB_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/fullstack';

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(
  session({
    secret: 'lab-final-secret',
    resave: false,
    saveUninitialized: true,
    store: MongoStore.create({ mongoUrl: DB_URI }),
  })
);

// Connect to MongoDB
mongoose
  .connect(DB_URI)
  .then(() => console.log('lab-final connected to MongoDB'))
  .catch((err) => console.error('Mongo connection error (lab-final):', err));

// Helper: recalculate cart total server-side
function recalcCart(cart) {
  if (!cart || !Array.isArray(cart.items)) return { items: [], total: 0 };
  let total = 0;
  cart.items.forEach((it) => {
    const price = Number(it.price) || 0;
    const qty = Number(it.quantity) || 0;
    total += price * qty;
  });
  cart.total = total;
  return cart;
}

// Home - list products from existing DB
app.get('/', async (req, res) => {
  const products = await Product.find().limit(50).lean();
  res.render('index', { products, cart: req.session.cart || { items: [], total: 0 } });
});

// Add product to cart (prevent duplicate products by merging quantity)
app.post('/cart/add', async (req, res) => {
  try {
    const { productId, quantity = 1 } = req.body;
    if (!productId) return res.status(400).send('productId required');
    const product = await Product.findById(productId).lean();
    if (!product) return res.status(404).send('Product not found');

    req.session.cart = req.session.cart || { items: [], total: 0 };
    const existing = req.session.cart.items.find((i) => String(i.productId) === String(product._id));
    const qty = Math.max(1, Number(quantity));
    const price = Number(product.price) || 0;
    if (existing) {
      existing.quantity = Number(existing.quantity) + qty;
      existing.price = price; // keep price current
    } else {
      req.session.cart.items.push({ productId: product._id, name: product.name, price, quantity: qty });
    }
    recalcCart(req.session.cart);
    await req.session.save();
    res.redirect('/cart');
  } catch (err) {
    console.error(err);
    res.status(500).send('Error adding to cart');
  }
});

// View cart
app.get('/cart', (req, res) => {
  const msg = req.query.msg === 'cart-empty' ? 'Your cart is empty.' : null;
  req.session.cart = recalcCart(req.session.cart || { items: [], total: 0 });
  res.render('cart', { cart: req.session.cart, msg });
});

// Remove item from cart
app.post('/cart/remove', (req, res) => {
  const { productId } = req.body;
  if (!req.session.cart) return res.redirect('/cart');
  req.session.cart.items = req.session.cart.items.filter((i) => String(i.productId) !== String(productId));
  recalcCart(req.session.cart);
  res.redirect('/cart');
});

// Checkout page - requires non-empty cart
app.get('/checkout', checkCartNotEmpty, (req, res) => {
  req.session.cart = recalcCart(req.session.cart);
  res.render('checkout', { cart: req.session.cart, errors: null, form: {} });
});

// POST checkout - validate inputs, recalc, save order, clear cart
app.post('/checkout', checkCartNotEmpty, async (req, res) => {
  try {
    const { name, email } = req.body;
    const errors = {};
    if (!name || name.trim().length < 2) errors.name = 'Name required';
    const emailRe = /\S+@\S+\.\S+/;
    if (!email || !emailRe.test(email)) errors.email = 'Valid email required';

    req.session.cart = recalcCart(req.session.cart);

    if (Object.keys(errors).length) {
      return res.render('checkout', { cart: req.session.cart, errors, form: { name, email } });
    }

    // Create order document with snapshot of items
    const order = new Order({
      customerName: name.trim(),
      email: email.trim(),
      items: req.session.cart.items.map((it) => ({ product: it.productId, name: it.name, price: it.price, quantity: it.quantity })),
      totalAmount: req.session.cart.total,
    });
    await order.save();

    // Clear cart session
    req.session.cart = { items: [], total: 0 };
    await req.session.save();

    res.redirect(`/order/${order._id}`);
  } catch (err) {
    console.error(err);
    res.status(500).send('Checkout failed');
  }
});

// Order confirmation
app.get('/order/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('items.product').lean();
    if (!order) return res.status(404).send('Order not found');
    res.render('order-confirm', { order });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error loading order');
  }
});

// ADMIN - list orders
app.get('/admin/orders', adminOnly, async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).lean();
  res.render('admin-orders', { orders });
});

// ADMIN - confirm order
app.post('/admin/orders/:id/confirm', adminOnly, async (req, res) => {
  await Order.findByIdAndUpdate(req.params.id, { status: 'Confirmed' });
  res.redirect('/admin/orders');
});

// ADMIN - cancel order
app.post('/admin/orders/:id/cancel', adminOnly, async (req, res) => {
  await Order.findByIdAndUpdate(req.params.id, { status: 'Cancelled' });
  res.redirect('/admin/orders');
});

// Simple 404
app.use((req, res) => res.status(404).send('Not Found'));

app.listen(PORT, () => console.log(`lab-final listening on http://localhost:${PORT}`));