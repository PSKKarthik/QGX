const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const PushSubscription = require('../models/PushSubscription');

// GET /api/push/vapid-public-key — provide VAPID public key to frontend
router.get('/vapid-public-key', (req, res) => {
  const key = process.env.VAPID_PUBLIC_KEY;
  if (!key) return res.status(503).json({ message: 'Push notifications not configured.' });
  res.json({ publicKey: key });
});

// POST /api/push/subscribe — save a push subscription
router.post(
  '/subscribe',
  authGuard,
  [
    body('endpoint').notEmpty(),
    body('keys.p256dh').notEmpty(),
    body('keys.auth').notEmpty(),
  ],
  validate,
  async (req, res) => {
    try {
      const { endpoint, keys } = req.body;
      await PushSubscription.findOneAndUpdate(
        { user: req.user.id, endpoint },
        { user: req.user.id, endpoint, keys },
        { upsert: true, new: true }
      );
      res.status(201).json({ message: 'Subscribed to push notifications.' });
    } catch (error) {
      console.error('Push subscribe error:', error);
      res.status(500).json({ message: 'Server error.' });
    }
  }
);

// DELETE /api/push/unsubscribe — remove a push subscription
router.delete('/unsubscribe', authGuard, async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (endpoint) {
      await PushSubscription.deleteOne({ user: req.user.id, endpoint });
    } else {
      await PushSubscription.deleteMany({ user: req.user.id });
    }
    res.json({ message: 'Unsubscribed.' });
  } catch (error) {
    console.error('Push unsubscribe error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
