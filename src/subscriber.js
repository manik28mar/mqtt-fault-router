/**
 * subscriber.js — MQTT client and fault dispatch pipeline.
 *
 * Connects to the configured broker, subscribes to the fault topic,
 * and for each message: parses → enriches → deduplicates → notifies.
 */

import mqtt from 'mqtt';
import chalk from 'chalk';

import { parsePayload, enrich } from './enricher.js';
import { formatSlack, formatTeams } from './formatter.js';
import { sendWebhook } from './notifier.js';

/**
 * Start the MQTT subscriber and block indefinitely.
 *
 * @param {import('./config.js').Config}  cfg
 * @param {import('./db.js').DB}          db
 * @param {{ logger?: (msg: string) => void }} [opts]
 * @returns {Promise<mqtt.MqttClient>}  resolves once connected (rejects on fatal error)
 */
export async function startSubscriber(cfg, db, opts = {}) {
  const log = opts.logger || ((msg) => console.log(msg));
  const topic = cfg.broker.topic;

  const client = await connectBroker(cfg, log);

  client.subscribe(topic, (err) => {
    if (err) {
      log(chalk.red(`[mqtt] Failed to subscribe to '${topic}': ${err.message}`));
    } else {
      log(chalk.green(`[mqtt] Subscribed to '${topic}'`));
    }
  });

  client.on('message', async (incomingTopic, payload) => {
    await handleMessage(incomingTopic, payload, cfg, db, log);
  });

  // Periodic dedup pruning (every 10 minutes)
  setInterval(() => {
    db.pruneDedup(cfg.dedupWindowSec);
  }, 10 * 60 * 1000).unref();

  return client;
}

async function handleMessage(topic, payload, cfg, db, log) {
  const raw = parsePayload(payload);
  if (!raw) {
    log(chalk.yellow(`[mqtt] Ignored unparseable message on '${topic}'`));
    return;
  }

  const alert = enrich(raw, topic, db, cfg.dedupWindowSec);
  if (!alert) {
    log(chalk.dim(`[mqtt] Duplicate suppressed: ${raw.machine_id}/${raw.fault_code}`));
    return;
  }

  const sev = alert.severity;
  const sevColor = sev === 'critical' ? chalk.red : sev === 'warning' ? chalk.yellow : chalk.blue;
  log(sevColor(`[alert] ${alert.machineId}  ${alert.faultCode}  (${sev})  @ ${alert.detectedAt}`));

  const promises = [];

  if (cfg.slack?.webhookUrl) {
    promises.push(
      sendWebhook(cfg.slack.webhookUrl, formatSlack(alert))
        .then(() => log(chalk.dim('[notify] Slack: delivered')))
        .catch((e) => log(chalk.red(`[notify] Slack failed: ${e.message}`)))
    );
  }

  if (cfg.teams?.webhookUrl) {
    promises.push(
      sendWebhook(cfg.teams.webhookUrl, formatTeams(alert))
        .then(() => log(chalk.dim('[notify] Teams: delivered')))
        .catch((e) => log(chalk.red(`[notify] Teams failed: ${e.message}`)))
    );
  }

  if (!cfg.slack?.webhookUrl && !cfg.teams?.webhookUrl) {
    log(chalk.yellow('[notify] No webhook configured — alert logged only'));
  }

  await Promise.all(promises);
}

function connectBroker(cfg, log) {
  return new Promise((resolve, reject) => {
    const connectOpts = {
      reconnectPeriod: cfg.broker.reconnectPeriod,
    };
    if (cfg.broker.clientId) connectOpts.clientId = cfg.broker.clientId;
    if (cfg.broker.username) connectOpts.username = cfg.broker.username;
    if (cfg.broker.password) connectOpts.password = cfg.broker.password;

    const client = mqtt.connect(cfg.broker.url, connectOpts);

    client.once('connect', () => {
      log(chalk.green(`[mqtt] Connected to ${cfg.broker.url}`));
      resolve(client);
    });

    client.once('error', (err) => {
      // After initial connection attempt; subsequent errors are logged not thrown
      log(chalk.red(`[mqtt] Error: ${err.message}`));
    });

    client.on('reconnect', () => {
      log(chalk.yellow('[mqtt] Reconnecting…'));
    });

    client.on('offline', () => {
      log(chalk.yellow('[mqtt] Offline'));
    });

    // Give connection 15 s to succeed before rejecting
    const timer = setTimeout(() => {
      client.end(true);
      reject(new Error(`Could not connect to MQTT broker at ${cfg.broker.url} within 15 s`));
    }, 15_000);

    client.once('connect', () => clearTimeout(timer));
  });
}
