/**
 * seed.js — load fault codes from a user-supplied CSV into SQLite.
 *
 * Expected CSV format (header row required):
 *   code, description, severity, responsible_tech
 *
 * • Column names are case-insensitive and spaces are stripped.
 * • `severity` must be one of: info | warning | critical  (defaults to 'warning')
 * • `responsible_tech` is optional.
 * • Rows with an empty `code` are skipped.
 */

import { createReadStream } from 'node:fs';
import { parse } from 'csv-parse';

const VALID_SEVERITIES = new Set(['info', 'warning', 'critical']);

/**
 * Seed fault codes from a CSV file into the database.
 *
 * @param {string}                  csvPath
 * @param {import('./db.js').DB}    db
 * @returns {Promise<{inserted: number, skipped: number}>}
 */
export async function seedFaultCodes(csvPath, db) {
  const records = await parseCsv(csvPath);
  let inserted = 0;
  let skipped = 0;

  for (const row of records) {
    const code = (row.code || '').trim().toUpperCase();
    if (!code) { skipped++; continue; }

    const description = (row.description || '').trim();
    if (!description) { skipped++; continue; }

    let severity = (row.severity || 'warning').trim().toLowerCase();
    if (!VALID_SEVERITIES.has(severity)) severity = 'warning';

    const responsibleTech = (row.responsible_tech || row.responsibletech || '').trim();

    db.upsertFaultCode({ code, description, severity, responsibleTech });
    inserted++;
  }

  return { inserted, skipped };
}

function parseCsv(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    const source = createReadStream(filePath);
    // Attach error handler on the source stream so ENOENT is caught before
    // the stream is piped — otherwise Node emits an unhandled 'error' event.
    source.on('error', reject);

    const parser = parse({
      columns: (header) => header.map((h) => h.toLowerCase().replace(/\s+/g, '_')),
      skip_empty_lines: true,
      trim: true,
    });

    parser
      .on('data', (row) => rows.push(row))
      .on('end', () => resolve(rows))
      .on('error', reject);

    source.pipe(parser);
  });
}
