/**
 * db.js — SQLite database layer for mqtt-fault-router.
 *
 * Schema:
 *   machines(id, name, location)
 *   fault_codes(code, description, severity, responsible_tech)
 *   maintenance_log(id, machine_id, date, notes)
 *   alert_dedup(machine_id, fault_code, ts)   ← deduplication window
 */

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS machines (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  location TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS fault_codes (
  code             TEXT PRIMARY KEY,
  description      TEXT NOT NULL,
  severity         TEXT DEFAULT 'warning',
  responsible_tech TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS maintenance_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  machine_id TEXT NOT NULL,
  date       TEXT NOT NULL,
  notes      TEXT DEFAULT '',
  FOREIGN KEY (machine_id) REFERENCES machines(id)
);

CREATE INDEX IF NOT EXISTS idx_maint_machine ON maintenance_log (machine_id, date DESC);

CREATE TABLE IF NOT EXISTS alert_dedup (
  machine_id TEXT NOT NULL,
  fault_code TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  PRIMARY KEY (machine_id, fault_code)
);
`;

export class DB {
  /**
   * @param {string} dbPath - Absolute path to SQLite file.
   */
  constructor(dbPath) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this._db = new Database(dbPath);
    this._db.pragma('journal_mode = WAL');
    this._db.exec(SCHEMA);
  }

  // ---------------------------------------------------------------------------
  // Machines
  // ---------------------------------------------------------------------------

  upsertMachine({ id, name, location = '' }) {
    this._db.prepare(
      'INSERT OR REPLACE INTO machines (id, name, location) VALUES (?, ?, ?)'
    ).run(id, name, location);
  }

  getMachine(id) {
    return this._db.prepare('SELECT * FROM machines WHERE id = ?').get(id) || null;
  }

  allMachines() {
    return this._db.prepare('SELECT * FROM machines ORDER BY name').all();
  }

  // ---------------------------------------------------------------------------
  // Fault codes
  // ---------------------------------------------------------------------------

  upsertFaultCode({ code, description, severity = 'warning', responsibleTech = '' }) {
    this._db.prepare(
      'INSERT OR REPLACE INTO fault_codes (code, description, severity, responsible_tech) VALUES (?, ?, ?, ?)'
    ).run(code, description, severity, responsibleTech);
  }

  getFaultCode(code) {
    return this._db.prepare('SELECT * FROM fault_codes WHERE code = ?').get(code) || null;
  }

  allFaultCodes() {
    return this._db.prepare('SELECT * FROM fault_codes ORDER BY code').all();
  }

  faultCodeCount() {
    return this._db.prepare('SELECT COUNT(*) AS n FROM fault_codes').get().n;
  }

  // ---------------------------------------------------------------------------
  // Maintenance log
  // ---------------------------------------------------------------------------

  addMaintenance({ machineId, date, notes = '' }) {
    this._db.prepare(
      'INSERT INTO maintenance_log (machine_id, date, notes) VALUES (?, ?, ?)'
    ).run(machineId, date, notes);
  }

  lastMaintenance(machineId) {
    return this._db.prepare(
      'SELECT * FROM maintenance_log WHERE machine_id = ? ORDER BY date DESC LIMIT 1'
    ).get(machineId) || null;
  }

  // ---------------------------------------------------------------------------
  // Deduplication
  // ---------------------------------------------------------------------------

  /**
   * Returns true if this (machine, fault) was seen within the dedup window.
   * Always records the current timestamp.
   *
   * @param {string} machineId
   * @param {string} faultCode
   * @param {number} windowSec
   * @returns {boolean}
   */
  isDuplicate(machineId, faultCode, windowSec) {
    const now = Math.floor(Date.now() / 1000);
    const existing = this._db.prepare(
      'SELECT ts FROM alert_dedup WHERE machine_id = ? AND fault_code = ?'
    ).get(machineId, faultCode);

    if (existing && now - existing.ts < windowSec) {
      return true;
    }

    this._db.prepare(
      'INSERT OR REPLACE INTO alert_dedup (machine_id, fault_code, ts) VALUES (?, ?, ?)'
    ).run(machineId, faultCode, now);

    return false;
  }

  /** Remove dedup entries older than windowSec (called periodically). */
  pruneDedup(windowSec) {
    const cutoff = Math.floor(Date.now() / 1000) - windowSec;
    this._db.prepare('DELETE FROM alert_dedup WHERE ts < ?').run(cutoff);
  }

  close() {
    this._db.close();
  }
}
