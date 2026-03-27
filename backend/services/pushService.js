const webpush = require('web-push');

webpush.setVapidDetails(
  process.env.VAPID_MAILTO || 'mailto:admin@qgx.app',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

/**
 * Send a push notification to all subscriptions for a given user.
 * Automatically removes stale/expired subscriptions.
 * @param {string|ObjectId} userId
 * @param {{ title: string, body: string, icon?: string, url?: string }} payload
 */
async function sendPushToUser(userId, payload) {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;

  const PushSubscription = require('../models/PushSubscription');
  const subs = await PushSubscription.find({ user: userId });
  if (!subs.length) return;

  const notification = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: payload.icon || '/icons/icon-192.png',
    url: payload.url || '/',
  });

  const results = await Promise.allSettled(
    subs.map(s =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: s.keys },
        notification
      )
    )
  );

  // Remove subscriptions that are no longer valid (410 Gone)
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'rejected') {
      const statusCode = r.reason?.statusCode;
      if (statusCode === 410 || statusCode === 404) {
        await PushSubscription.deleteOne({ _id: subs[i]._id });
      }
    }
  }
}

module.exports = { webpush, sendPushToUser };
