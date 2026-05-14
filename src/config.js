/**
 * config.js — YAML config loader for mqtt-fault-router.
 *
 * Config file location (first found wins):
 *   1. $MQTT_FAULT_ROUTER_CONFIG env var
 *   2. ./fault-router.yaml  (current working directory)
 *   3. ~/.config/mqtt-fault-router/config.yaml
 */

import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';

const SEARCH_PATHS = [
  process.env.MQTT_FAULT_ROUTER_CONFIG || '',
  './fault-router.yaml',
  join(homedir(), '.config', 'mqtt-fault-router', 'config.yaml'),
];

/**
 * @typedef {Object} BrokerConfig
 * @property {string} url               - MQTT broker URL (e.g. mqtt://localhost:1883)
 * @property {string} [username]
 * @property {string} [password]
 * @property {string} [topic]           - Topic pattern (default: factory/+/fault)
 * @property {string} [clientId]        - MQTT client ID
 * @property {number} [reconnectPeriod] - ms between reconnect attempts (default: 5000)
 */

/**
 * @typedef {Object} Config
 * @property {BrokerConfig} broker
 * @property {{ webhookUrl: string, channel?: string }} [slack]
 * @property {{ webhookUrl: string }} [teams]
 * @property {string} db                 - Path to SQLite database
 * @property {string} [faultCodesCsv]   - Path to fault codes CSV for seeding
 * @property {number} [dedupWindowSec]  - Suppress duplicate alerts within N seconds (default: 300)
 */

/**
 * Load config from YAML file, falling back to built-in defaults.
 *
 * @param {string} [overridePath]
 * @returns {Config}
 */
export function loadConfig(overridePath) {
  const candidates = overridePath ? [overridePath] : SEARCH_PATHS;

  for (const p of candidates) {
    if (p && existsSync(p)) {
      const raw = yaml.load(readFileSync(p, 'utf8')) || {};
      return parseConfig(raw);
    }
  }

  return defaultConfig();
}

function defaultConfig() {
  return {
    broker: {
      url: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',
      topic: process.env.MQTT_TOPIC || 'factory/+/fault',
      reconnectPeriod: 5000,
    },
    slack: null,
    teams: null,
    db: join(homedir(), '.local', 'share', 'mqtt-fault-router', 'faults.db'),
    faultCodesCsv: null,
    dedupWindowSec: 300,
  };
}

function parseConfig(raw) {
  const broker = raw.broker || {};
  const slack = raw.slack
    ? { webhookUrl: raw.slack.webhook_url || raw.slack.webhookUrl || '', channel: raw.slack.channel }
    : null;
  const teams = raw.teams
    ? { webhookUrl: raw.teams.webhook_url || raw.teams.webhookUrl || '' }
    : null;

  return {
    broker: {
      url: process.env.MQTT_BROKER_URL || broker.url || 'mqtt://localhost:1883',
      username: broker.username,
      password: broker.password,
      topic: process.env.MQTT_TOPIC || broker.topic || 'factory/+/fault',
      clientId: broker.client_id || broker.clientId,
      reconnectPeriod: Number(broker.reconnect_period || broker.reconnectPeriod || 5000),
    },
    slack,
    teams,
    db: raw.db || join(homedir(), '.local', 'share', 'mqtt-fault-router', 'faults.db'),
    faultCodesCsv: raw.fault_codes_csv || raw.faultCodesCsv || null,
    dedupWindowSec: Number(raw.dedup_window_sec || raw.dedupWindowSec || 300),
  };
}

export { parseConfig };
