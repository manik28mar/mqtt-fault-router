import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { DB } from '../src/db.js';

let db;
let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mqtt-fault-router-'));
  db = new DB(join(tmpDir, 'test.db'));
});

afterEach(() => {
  db.close();
  rmSync(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Machines
// ---------------------------------------------------------------------------

describe('DB — machines', () => {
  it('inserts and retrieves a machine', () => {
    db.upsertMachine({ id: 'pump-001', name: 'Pump 1', location: 'Bay A' });
    const m = db.getMachine('pump-001');
    expect(m).not.toBeNull();
    expect(m.name).toBe('Pump 1');
    expect(m.location).toBe('Bay A');
  });

  it('upsert updates existing machine', () => {
    db.upsertMachine({ id: 'pump-001', name: 'Pump 1', location: 'Bay A' });
    db.upsertMachine({ id: 'pump-001', name: 'Pump 1 (renamed)', location: 'Bay B' });
    const m = db.getMachine('pump-001');
    expect(m.name).toBe('Pump 1 (renamed)');
    expect(m.location).toBe('Bay B');
  });

  it('returns null for unknown machine', () => {
    expect(db.getMachine('nope')).toBeNull();
  });

  it('allMachines returns all in name order', () => {
    db.upsertMachine({ id: 'z', name: 'Zebra' });
    db.upsertMachine({ id: 'a', name: 'Alpha' });
    const all = db.allMachines();
    expect(all[0].name).toBe('Alpha');
    expect(all[1].name).toBe('Zebra');
  });

  it('location defaults to empty string', () => {
    db.upsertMachine({ id: 'm1', name: 'M1' });
    expect(db.getMachine('m1').location).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Fault codes
// ---------------------------------------------------------------------------

describe('DB — fault codes', () => {
  it('inserts and retrieves a fault code', () => {
    db.upsertFaultCode({ code: 'TEMP_HIGH', description: 'Temperature too high', severity: 'critical', responsibleTech: 'Alice' });
    const fc = db.getFaultCode('TEMP_HIGH');
    expect(fc).not.toBeNull();
    expect(fc.description).toBe('Temperature too high');
    expect(fc.severity).toBe('critical');
    expect(fc.responsible_tech).toBe('Alice');
  });

  it('code is stored uppercased by caller convention', () => {
    db.upsertFaultCode({ code: 'PRESS_LOW', description: 'Low pressure', severity: 'warning', responsibleTech: '' });
    expect(db.getFaultCode('PRESS_LOW')).not.toBeNull();
  });

  it('returns null for unknown code', () => {
    expect(db.getFaultCode('UNKNOWN')).toBeNull();
  });

  it('faultCodeCount is accurate', () => {
    expect(db.faultCodeCount()).toBe(0);
    db.upsertFaultCode({ code: 'A', description: 'A', severity: 'info', responsibleTech: '' });
    db.upsertFaultCode({ code: 'B', description: 'B', severity: 'warning', responsibleTech: '' });
    expect(db.faultCodeCount()).toBe(2);
  });

  it('allFaultCodes returns all in code order', () => {
    db.upsertFaultCode({ code: 'Z_FAULT', description: 'Z', severity: 'info', responsibleTech: '' });
    db.upsertFaultCode({ code: 'A_FAULT', description: 'A', severity: 'info', responsibleTech: '' });
    const all = db.allFaultCodes();
    expect(all[0].code).toBe('A_FAULT');
  });
});

// ---------------------------------------------------------------------------
// Maintenance log
// ---------------------------------------------------------------------------

describe('DB — maintenance log', () => {
  it('returns null when no maintenance recorded', () => {
    expect(db.lastMaintenance('pump-001')).toBeNull();
  });

  it('records and retrieves last maintenance', () => {
    // FK: machine must exist before adding maintenance
    db.upsertMachine({ id: 'pump-001', name: 'Pump 1' });
    db.addMaintenance({ machineId: 'pump-001', date: '2026-04-01', notes: 'Monthly PM' });
    const m = db.lastMaintenance('pump-001');
    expect(m.date).toBe('2026-04-01');
    expect(m.notes).toBe('Monthly PM');
  });

  it('returns most recent maintenance when multiple exist', () => {
    db.upsertMachine({ id: 'pump-001', name: 'Pump 1' });
    db.addMaintenance({ machineId: 'pump-001', date: '2026-01-01', notes: 'Old' });
    db.addMaintenance({ machineId: 'pump-001', date: '2026-05-01', notes: 'Recent' });
    const m = db.lastMaintenance('pump-001');
    expect(m.date).toBe('2026-05-01');
  });
});

// ---------------------------------------------------------------------------
// Deduplication
// ---------------------------------------------------------------------------

describe('DB — deduplication', () => {
  it('first occurrence is not a duplicate', () => {
    expect(db.isDuplicate('pump-001', 'TEMP_HIGH', 300)).toBe(false);
  });

  it('second occurrence within window is a duplicate', () => {
    db.isDuplicate('pump-001', 'TEMP_HIGH', 300);
    expect(db.isDuplicate('pump-001', 'TEMP_HIGH', 300)).toBe(true);
  });

  it('different machine IDs are independent', () => {
    db.isDuplicate('pump-001', 'TEMP_HIGH', 300);
    expect(db.isDuplicate('pump-002', 'TEMP_HIGH', 300)).toBe(false);
  });

  it('different fault codes on same machine are independent', () => {
    db.isDuplicate('pump-001', 'TEMP_HIGH', 300);
    expect(db.isDuplicate('pump-001', 'PRESS_LOW', 300)).toBe(false);
  });

  it('window=0 never deduplicates', () => {
    db.isDuplicate('pump-001', 'TEMP_HIGH', 0);
    // Window of 0: now - ts = 0, which is not < 0, so never suppressed
    expect(db.isDuplicate('pump-001', 'TEMP_HIGH', 0)).toBe(false);
  });

  it('pruneDedup removes old entries', () => {
    // Record a hit, then manually back-date it
    db.isDuplicate('pump-001', 'OLD_FAULT', 300);
    db._db.prepare(
      "UPDATE alert_dedup SET ts = ts - 9999 WHERE machine_id = 'pump-001' AND fault_code = 'OLD_FAULT'"
    ).run();
    db.pruneDedup(300);
    // After prune, the same fault should not be considered a duplicate
    expect(db.isDuplicate('pump-001', 'OLD_FAULT', 300)).toBe(false);
  });
});
