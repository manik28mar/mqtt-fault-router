import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { parsePayload, enrich } from '../src/enricher.js';
import { DB } from '../src/db.js';

let db;
let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'enricher-test-'));
  db = new DB(join(tmpDir, 'test.db'));

  // Seed test data
  db.upsertMachine({ id: 'pump-001', name: 'Pump 1', location: 'Bay A' });
  db.upsertFaultCode({
    code: 'TEMP_HIGH',
    description: 'Temperature exceeds threshold',
    severity: 'critical',
    responsibleTech: 'Alice Chen',
  });
  db.addMaintenance({ machineId: 'pump-001', date: '2026-04-15', notes: 'Monthly PM' });
});

afterEach(() => {
  db.close();
  rmSync(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// parsePayload
// ---------------------------------------------------------------------------

describe('parsePayload', () => {
  it('parses a valid JSON buffer', () => {
    const buf = Buffer.from(JSON.stringify({ machine_id: 'pump-001', fault_code: 'TEMP_HIGH', value: 97.5 }));
    const result = parsePayload(buf);
    expect(result.machine_id).toBe('pump-001');
    expect(result.fault_code).toBe('TEMP_HIGH');
    expect(result.value).toBe(97.5);
  });

  it('parses a valid JSON string', () => {
    const result = parsePayload('{"machine_id":"m","fault_code":"F"}');
    expect(result.machine_id).toBe('m');
  });

  it('returns null for invalid JSON', () => {
    expect(parsePayload('not json')).toBeNull();
  });

  it('returns null when machine_id is missing', () => {
    expect(parsePayload('{"fault_code":"F"}')).toBeNull();
  });

  it('returns null when fault_code is missing', () => {
    expect(parsePayload('{"machine_id":"m"}')).toBeNull();
  });

  it('returns null for empty buffer', () => {
    expect(parsePayload(Buffer.from(''))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// enrich — happy path
// ---------------------------------------------------------------------------

describe('enrich — happy path', () => {
  it('returns an enriched alert with machine info', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH', value: 97.5 };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert).not.toBeNull();
    expect(alert.machineName).toBe('Pump 1');
    expect(alert.machineLocation).toBe('Bay A');
  });

  it('populates fault description from DB', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert.faultDescription).toBe('Temperature exceeds threshold');
    expect(alert.severity).toBe('critical');
    expect(alert.responsibleTech).toBe('Alice Chen');
  });

  it('populates last maintenance info', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert.lastMaintenanceDate).toBe('2026-04-15');
    expect(alert.lastMaintenanceNotes).toBe('Monthly PM');
  });

  it('includes the MQTT topic', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert.topic).toBe('factory/pump-001/fault');
  });

  it('passes through value field', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH', value: 102.3 };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert.value).toBe(102.3);
  });

  it('value is null when not in payload', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'factory/pump-001/fault', db, 300);
    expect(alert.value).toBeNull();
  });

  it('fault code is uppercased', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'temp_high' };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.faultCode).toBe('TEMP_HIGH');
  });
});

// ---------------------------------------------------------------------------
// enrich — unknown machine / fault code
// ---------------------------------------------------------------------------

describe('enrich — unknown machine / fault code', () => {
  it('falls back to machineId when machine not in DB', () => {
    const raw = { machine_id: 'unknown-machine', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.machineName).toBe('unknown-machine');
    expect(alert.machineLocation).toBe('');
  });

  it('falls back to fault code as description when code not in DB', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'UNKNOWN_FAULT' };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.faultDescription).toBe('UNKNOWN_FAULT');
    expect(alert.severity).toBe('warning');
    expect(alert.responsibleTech).toBe('');
  });

  it('lastMaintenance is null when no records', () => {
    db.upsertMachine({ id: 'new-machine', name: 'New' });
    const raw = { machine_id: 'new-machine', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.lastMaintenanceDate).toBeNull();
    expect(alert.lastMaintenanceNotes).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// enrich — deduplication
// ---------------------------------------------------------------------------

describe('enrich — deduplication', () => {
  it('returns null on second call within dedup window', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const first  = enrich(raw, 'topic', db, 300);
    const second = enrich(raw, 'topic', db, 300);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('same fault on different machine is not suppressed', () => {
    const raw1 = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const raw2 = { machine_id: 'pump-002', fault_code: 'TEMP_HIGH' };
    enrich(raw1, 'topic', db, 300);
    expect(enrich(raw2, 'topic', db, 300)).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// enrich — timestamp resolution
// ---------------------------------------------------------------------------

describe('enrich — timestamp resolution', () => {
  it('accepts ISO-8601 string timestamp', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH', timestamp: '2026-05-10T12:00:00Z' };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.detectedAt).toBe('2026-05-10T12:00:00.000Z');
  });

  it('accepts Unix epoch in seconds', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH', timestamp: 1746878400 };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.detectedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('accepts Unix epoch in milliseconds', () => {
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH', timestamp: 1746878400000 };
    const alert = enrich(raw, 'topic', db, 300);
    expect(alert.detectedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('uses current time when timestamp omitted', () => {
    const before = Date.now();
    const raw = { machine_id: 'pump-001', fault_code: 'TEMP_HIGH' };
    const alert = enrich(raw, 'topic', db, 300);
    const after = Date.now();
    const ts = new Date(alert.detectedAt).getTime();
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });
});
