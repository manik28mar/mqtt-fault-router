/**
 * enricher.js — parse incoming MQTT fault payloads and enrich with DB lookups.
 *
 * Expected MQTT message (JSON):
 * {
 *   "machine_id": "pump-001",
 *   "fault_code":  "TEMP_HIGH",
 *   "value":       97.5,          // optional — raw sensor reading that triggered fault
 *   "timestamp":   "2026-05-10T14:32:00Z"   // optional — ISO-8601 or epoch ms
 * }
 *
 * Returns an enriched alert object, or null if the payload is invalid / duplicate.
 */

/**
 * @typedef {Object} RawFault
 * @property {string}        machine_id
 * @property {string}        fault_code
 * @property {number|string} [value]
 * @property {string|number} [timestamp]
 */

/**
 * @typedef {Object} EnrichedAlert
 * @property {string}      machineId
 * @property {string}      machineName
 * @property {string}      machineLocation
 * @property {string}      faultCode
 * @property {string}      faultDescription
 * @property {string}      severity          - 'info' | 'warning' | 'critical'
 * @property {string}      responsibleTech
 * @property {string|null} lastMaintenanceDate
 * @property {string|null} lastMaintenanceNotes
 * @property {string|number|null} value
 * @property {string}      detectedAt        - ISO-8601 UTC string
 * @property {string}      topic             - originating MQTT topic
 */

/**
 * Parse the raw MQTT message buffer.
 *
 * @param {Buffer|string} payload
 * @returns {RawFault|null}
 */
export function parsePayload(payload) {
  try {
    const raw = typeof payload === 'string' ? payload : payload.toString('utf8');
    const obj = JSON.parse(raw);
    if (!obj.machine_id || !obj.fault_code) return null;
    return obj;
  } catch {
    return null;
  }
}

/**
 * Enrich a parsed fault with database lookups.
 *
 * @param {RawFault}   raw
 * @param {string}     topic   - MQTT topic the message arrived on
 * @param {import('./db.js').DB} db
 * @param {number}     dedupWindowSec
 * @returns {EnrichedAlert|null}  null when duplicate suppressed
 */
export function enrich(raw, topic, db, dedupWindowSec) {
  const machineId = String(raw.machine_id).trim();
  const faultCode = String(raw.fault_code).trim().toUpperCase();

  // Deduplication check
  if (db.isDuplicate(machineId, faultCode, dedupWindowSec)) {
    return null;
  }

  const machine = db.getMachine(machineId);
  const faultDef = db.getFaultCode(faultCode);
  const lastMaint = db.lastMaintenance(machineId);

  const detectedAt = resolveTimestamp(raw.timestamp);

  return {
    machineId,
    machineName:           machine?.name     || machineId,
    machineLocation:       machine?.location || '',
    faultCode,
    faultDescription:      faultDef?.description      || faultCode,
    severity:              faultDef?.severity          || 'warning',
    responsibleTech:       faultDef?.responsible_tech  || '',
    lastMaintenanceDate:   lastMaint?.date  || null,
    lastMaintenanceNotes:  lastMaint?.notes || null,
    value:                 raw.value ?? null,
    detectedAt,
    topic,
  };
}

function resolveTimestamp(ts) {
  if (!ts) return new Date().toISOString();
  // Numeric epoch (ms or s)
  if (typeof ts === 'number') {
    const ms = ts > 1e10 ? ts : ts * 1000;
    return new Date(ms).toISOString();
  }
  // ISO string passthrough
  try { return new Date(ts).toISOString(); } catch { return new Date().toISOString(); }
}
