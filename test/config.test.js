import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { loadConfig, parseConfig } from '../src/config.js';

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

describe('loadConfig — defaults', () => {
  it('returns default broker URL when no file found', () => {
    const cfg = loadConfig('/nonexistent/path.yaml');
    expect(cfg.broker.url).toMatch(/mqtt:\/\/localhost/);
  });

  it('default topic is factory/+/fault', () => {
    const cfg = loadConfig('/nonexistent/path.yaml');
    expect(cfg.broker.topic).toBe('factory/+/fault');
  });

  it('default dedupWindowSec is 300', () => {
    const cfg = loadConfig('/nonexistent/path.yaml');
    expect(cfg.dedupWindowSec).toBe(300);
  });

  it('slack and teams are null by default', () => {
    const cfg = loadConfig('/nonexistent/path.yaml');
    expect(cfg.slack).toBeNull();
    expect(cfg.teams).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// YAML parsing
// ---------------------------------------------------------------------------

let tmpFile;

beforeEach(() => {
  tmpFile = join(tmpdir(), `mqtt-fault-router-test-${Date.now()}.yaml`);
});

afterEach(() => {
  try { unlinkSync(tmpFile); } catch {}
});

function writeYaml(content) {
  writeFileSync(tmpFile, content, 'utf8');
  return tmpFile;
}

describe('loadConfig — YAML', () => {
  it('reads broker URL from YAML', () => {
    const path = writeYaml('broker:\n  url: "mqtt://plc1:1884"\n');
    const cfg = loadConfig(path);
    expect(cfg.broker.url).toBe('mqtt://plc1:1884');
  });

  it('reads broker topic from YAML', () => {
    const path = writeYaml('broker:\n  topic: "plant/+/alerts"\n');
    const cfg = loadConfig(path);
    expect(cfg.broker.topic).toBe('plant/+/alerts');
  });

  it('reads slack webhook URL from YAML', () => {
    const path = writeYaml('slack:\n  webhook_url: "https://hooks.slack.com/abc"\n');
    const cfg = loadConfig(path);
    expect(cfg.slack?.webhookUrl).toBe('https://hooks.slack.com/abc');
  });

  it('reads teams webhook URL from YAML', () => {
    const path = writeYaml('teams:\n  webhook_url: "https://outlook.office.com/webhook/xyz"\n');
    const cfg = loadConfig(path);
    expect(cfg.teams?.webhookUrl).toBe('https://outlook.office.com/webhook/xyz');
  });

  it('reads dedup window from YAML', () => {
    const path = writeYaml('dedup_window_sec: 600\n');
    const cfg = loadConfig(path);
    expect(cfg.dedupWindowSec).toBe(600);
  });

  it('reads username and password from YAML', () => {
    const path = writeYaml('broker:\n  url: "mqtt://host:1883"\n  username: admin\n  password: secret\n');
    const cfg = loadConfig(path);
    expect(cfg.broker.username).toBe('admin');
    expect(cfg.broker.password).toBe('secret');
  });

  it('reads custom db path', () => {
    const path = writeYaml('db: /tmp/custom.db\n');
    const cfg = loadConfig(path);
    expect(cfg.db).toBe('/tmp/custom.db');
  });

  it('reconnectPeriod defaults to 5000', () => {
    const path = writeYaml('broker:\n  url: "mqtt://host"\n');
    const cfg = loadConfig(path);
    expect(cfg.broker.reconnectPeriod).toBe(5000);
  });
});

// ---------------------------------------------------------------------------
// parseConfig directly
// ---------------------------------------------------------------------------

describe('parseConfig', () => {
  it('handles empty object gracefully', () => {
    const cfg = parseConfig({});
    expect(cfg.broker.url).toBeDefined();
    expect(cfg.slack).toBeNull();
    expect(cfg.teams).toBeNull();
  });

  it('coerces reconnectPeriod to number', () => {
    const cfg = parseConfig({ broker: { reconnect_period: '2000' } });
    expect(cfg.broker.reconnectPeriod).toBe(2000);
  });

  it('coerces dedupWindowSec to number', () => {
    const cfg = parseConfig({ dedup_window_sec: '120' });
    expect(cfg.dedupWindowSec).toBe(120);
  });
});
