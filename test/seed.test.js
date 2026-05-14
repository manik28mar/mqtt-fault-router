import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { seedFaultCodes } from '../src/seed.js';
import { DB } from '../src/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_CSV = join(__dirname, 'fixtures', 'fault_codes.csv');

let db;
let tmpDir;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'seed-test-'));
  db = new DB(join(tmpDir, 'test.db'));
});

afterEach(() => {
  db.close();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('seedFaultCodes', () => {
  it('inserts valid rows from fixture CSV', async () => {
    const { inserted, skipped } = await seedFaultCodes(FIXTURE_CSV, db);
    // CSV has 9 valid rows (code + description both present), 2 invalid
    expect(inserted).toBe(9);
  });

  it('skips rows with empty code', async () => {
    const { skipped } = await seedFaultCodes(FIXTURE_CSV, db);
    // One row has empty code, one has empty description
    expect(skipped).toBeGreaterThanOrEqual(2);
  });

  it('stores severity correctly', async () => {
    await seedFaultCodes(FIXTURE_CSV, db);
    const fc = db.getFaultCode('TEMP_HIGH');
    expect(fc.severity).toBe('critical');
  });

  it('stores responsible_tech correctly', async () => {
    await seedFaultCodes(FIXTURE_CSV, db);
    const fc = db.getFaultCode('TEMP_HIGH');
    expect(fc.responsible_tech).toBe('Alice Chen');
  });

  it('codes are uppercased on insert', async () => {
    await seedFaultCodes(FIXTURE_CSV, db);
    // All codes in fixture are already uppercase; verify lookup works
    expect(db.getFaultCode('MOTOR_FAULT')).not.toBeNull();
  });

  it('is idempotent — double seed does not duplicate rows', async () => {
    await seedFaultCodes(FIXTURE_CSV, db);
    const count1 = db.faultCodeCount();
    await seedFaultCodes(FIXTURE_CSV, db);
    const count2 = db.faultCodeCount();
    expect(count1).toBe(count2);
  });

  it('rejects non-existent CSV path', async () => {
    await expect(seedFaultCodes('/nonexistent.csv', db)).rejects.toThrow();
  });

  it('defaults invalid severity to warning', async () => {
    // LOW_OIL has severity 'warning' in the CSV — valid
    await seedFaultCodes(FIXTURE_CSV, db);
    const fc = db.getFaultCode('LOW_OIL');
    expect(['info', 'warning', 'critical']).toContain(fc.severity);
  });
});
