# Contributing to mqtt-fault-router

## Getting started

```bash
git clone https://github.com/manik28mar/mqtt-fault-router
cd mqtt-fault-router
npm install
npm test        # 86 tests — no broker, no external services required
```

## Code style

- ESM modules (`import`/`export`) throughout — no CommonJS.
- Max line length: 100 characters.
- All public functions must have a JSDoc comment.
- New features need tests. Coverage target: ≥ 90% for `src/`.

## Running tests

```bash
npm test              # vitest run (one-shot)
npm run test:watch    # vitest watch mode
```

Tests are fully offline. No MQTT broker, no Slack/Teams webhook, no network access.

## Submitting a pull request

1. Fork and create a feature branch.
2. `npm test` must pass before opening a PR.
3. Keep PRs focused — one logical change per PR.
4. Update `README.md` if you change config keys or CLI options.

## Reporting bugs

Open an issue at https://github.com/manik28mar/mqtt-fault-router/issues with:
- MQTT broker software + version (e.g. Mosquitto 2.0, EMQX 5.x)
- Node.js version (`node --version`)
- Sample MQTT payload that triggered the issue
- Expected vs actual alert output

## Good first issues

- Support for additional notification targets (PagerDuty, webhook.site, email)
- `mqtt-fault-router add-machine` CLI command for inserting machine records without raw SQL
- Grafana/InfluxDB sink for fault event time-series
- Watch mode: `--watch` flag to reload config without restart
