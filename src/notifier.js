/**
 * notifier.js — HTTP webhook delivery with exponential back-off retry.
 */

import axios from 'axios';

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

/**
 * POST a payload to a webhook URL, retrying up to MAX_RETRIES times.
 *
 * @param {string} webhookUrl
 * @param {object} payload
 * @param {{ timeout?: number }} [opts]
 * @returns {Promise<void>}
 * @throws {Error} after all retries exhausted
 */
export async function sendWebhook(webhookUrl, payload, opts = {}) {
  const timeout = opts.timeout ?? 10_000;

  let lastErr;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      await axios.post(webhookUrl, payload, {
        headers: { 'Content-Type': 'application/json' },
        timeout,
      });
      return;
    } catch (err) {
      lastErr = err;
      // Don't retry on 4xx (configuration error)
      const status = err.response?.status;
      if (status && status >= 400 && status < 500) {
        throw new Error(`Webhook rejected (HTTP ${status}): ${err.message}`);
      }
      if (attempt < MAX_RETRIES) {
        await delay(BASE_DELAY_MS * 2 ** attempt);
      }
    }
  }

  throw new Error(`Webhook delivery failed after ${MAX_RETRIES + 1} attempts: ${lastErr?.message}`);
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
