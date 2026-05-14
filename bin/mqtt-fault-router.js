#!/usr/bin/env node
/**
 * mqtt-fault-router — CLI entry point.
 *
 * Commands:
 *   start   Connect to broker and route fault alerts (default)
 *   seed    Load fault codes from a CSV file into the local database
 *   status  Show database summary (machine count, fault code count)
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { join } from 'node:path';

import { loadConfig } from '../src/config.js';
import { DB } from '../src/db.js';
import { startSubscriber } from '../src/subscriber.js';
import { seedFaultCodes } from '../src/seed.js';

const program = new Command();

program
  .name('mqtt-fault-router')
  .description('MQTT machine fault router — enriches PLC faults and routes alerts to Slack / Teams')
  .version('0.1.0');

// ---------------------------------------------------------------------------
// start (default)
// ---------------------------------------------------------------------------
program
  .command('start', { isDefault: true })
  .description('Connect to the MQTT broker and start routing fault alerts')
  .option('-c, --config <path>', 'Path to YAML config file')
  .action(async (opts) => {
    const cfg = loadConfig(opts.config);
    const db  = new DB(cfg.db);

    console.log(chalk.bold('mqtt-fault-router v0.1.0'));
    console.log(`Broker:  ${cfg.broker.url}`);
    console.log(`Topic:   ${cfg.broker.topic}`);
    console.log(`DB:      ${cfg.db}`);
    console.log('');

    if (!cfg.slack?.webhookUrl && !cfg.teams?.webhookUrl) {
      console.warn(chalk.yellow(
        'Warning: No webhook configured. Alerts will be logged to stdout only.\n' +
        'Add slack.webhook_url or teams.webhook_url in your config file.'
      ));
    }

    try {
      await startSubscriber(cfg, db);
      // startSubscriber keeps the process alive via the MQTT event loop
    } catch (err) {
      console.error(chalk.red(`Fatal: ${err.message}`));
      process.exit(1);
    }
  });

// ---------------------------------------------------------------------------
// seed
// ---------------------------------------------------------------------------
program
  .command('seed')
  .description('Load fault codes from a CSV file into the local database')
  .option('-c, --config <path>', 'Path to YAML config file')
  .requiredOption('-f, --file <path>', 'Path to fault codes CSV')
  .action(async (opts) => {
    const cfg = loadConfig(opts.config);
    const db  = new DB(cfg.db);

    console.log(`Seeding fault codes from: ${opts.file}`);
    console.log(`Database: ${cfg.db}\n`);

    try {
      const { inserted, skipped } = await seedFaultCodes(opts.file, db);
      console.log(chalk.green(`✓ Inserted: ${inserted}`));
      if (skipped) console.log(chalk.yellow(`  Skipped:  ${skipped} (missing code or description)`));
      console.log(`\nTotal fault codes in database: ${db.faultCodeCount()}`);
    } catch (err) {
      console.error(chalk.red(`Seed failed: ${err.message}`));
      process.exit(1);
    }

    db.close();
  });

// ---------------------------------------------------------------------------
// status
// ---------------------------------------------------------------------------
program
  .command('status')
  .description('Show database summary')
  .option('-c, --config <path>', 'Path to YAML config file')
  .action((opts) => {
    const cfg = loadConfig(opts.config);
    const db  = new DB(cfg.db);

    const machines   = db.allMachines();
    const faultCodes = db.allFaultCodes();

    console.log(chalk.bold('mqtt-fault-router database status'));
    console.log(`DB: ${cfg.db}\n`);

    console.log(`Machines (${machines.length}):`);
    if (machines.length) {
      for (const m of machines) {
        console.log(`  ${m.id.padEnd(20)} ${m.name}${m.location ? ` — ${m.location}` : ''}`);
      }
    } else {
      console.log('  (none — machines are added automatically from MQTT messages)');
    }

    console.log(`\nFault codes (${faultCodes.length}):`);
    if (faultCodes.length) {
      for (const f of faultCodes) {
        const sev = f.severity === 'critical' ? chalk.red(f.severity)
          : f.severity === 'warning' ? chalk.yellow(f.severity)
          : chalk.blue(f.severity);
        console.log(`  ${f.code.padEnd(20)} [${sev}]  ${f.description}`);
      }
    } else {
      console.log('  (none — run: mqtt-fault-router seed --file fault_codes.csv)');
    }

    db.close();
  });

program.parse();
