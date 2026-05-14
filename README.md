# mqtt-fault-router

**MQTT machine fault router** — subscribes to your factory's MQTT broker, enriches PLC fault events with machine metadata and maintenance history, and routes formatted alerts to Slack or Microsoft Teams.

Zero cloud dependencies. Runs as a local process on any machine with network access to your broker.

---

## How it works

1. **Subscribe** to a configurable MQTT topic pattern (default: `factory/+/fault`)
2. **Parse** the JSON fault payload (`machine_id`, `fault_code`, optional `value` + `timestamp`)
3. **Enrich** via local SQLite lookups: machine name/location, fault description/severity, last maintenance date
4. **Deduplicate** — suppress repeat alerts for the same (machine, fault) within a configurable window
5. **Route** a formatted alert to Slack (Block Kit) and/or Teams (MessageCard) via webhook

---

## Quick start

**Requirements:** Node.js ≥ 20, an MQTT broker (Mosquitto, EMQX, HiveMQ, or any factory broker).

```bash
# 1. Install
npm install -g mqtt-fault-router
# or: npx mqtt-fault-router

# 2. Copy config and edit
cp fault-router.example.yaml fault-router.yaml
# Set broker.url and slack.webhook_url

# 3. Load your fault codes
mqtt-fault-router seed --file fault_codes.csv

# 4. Start routing
mqtt-fault-router start
```

---

## MQTT message format

Publish JSON to any topic matching your configured pattern (default `factory/+/fault`):

```json
{
  "machine_id": "pump-001",
  "fault_code":  "TEMP_HIGH",
  "value":       97.5,
  "timestamp":   "2026-05-14T08:32:00Z"
}
```

| Field | Required | Description |
|---|---|---|
| `machine_id` | ✅ | Matches a machine in the local database |
| `fault_code` | ✅ | Matched against fault codes loaded via `seed` |
| `value` | ❌ | Raw sensor reading that triggered the fault |
| `timestamp` | ❌ | ISO-8601 string, Unix epoch (s or ms), or omit for current time |

---

## Commands

```
mqtt-fault-router start [--config <path>]    Connect and route alerts (default)
mqtt-fault-router seed  --file <csv>         Load fault codes into local database
mqtt-fault-router status                     Show database summary
```

---

## Slack alert format

```
🔴 CRITICAL — Pump 1
┌──────────────────────────────────────────┐
│ Fault Code       │ TEMP_HIGH             │
│ Description      │ Temperature exceeds   │
│                  │ maximum threshold     │
│ Location         │ Bay A                 │
│ Responsible Tech │ Alice Chen            │
│ Sensor Value     │ 97.5                  │
│ Last Maintenance │ 2026-04-15 — Monthly PM│
│ Detected         │ 2026-05-14T08:32:00Z  │
└──────────────────────────────────────────┘
```

---

## Configuration

Config file location (first found wins):

1. `$MQTT_FAULT_ROUTER_CONFIG` env var
2. `./fault-router.yaml` (current working directory)
3. `~/.config/mqtt-fault-router/config.yaml`

`MQTT_BROKER_URL` and `MQTT_TOPIC` env vars always override the config file.

See [`fault-router.example.yaml`](fault-router.example.yaml) for all options.

### Key settings

| Setting | Default | Description |
|---|---|---|
| `broker.url` | `mqtt://localhost:1883` | MQTT broker URL |
| `broker.topic` | `factory/+/fault` | Topic subscription pattern |
| `broker.username` / `broker.password` | *(empty)* | Broker credentials |
| `slack.webhook_url` | *(none)* | Slack Incoming Webhook URL (from api.slack.com/messaging/webhooks) |
| `teams.webhook_url` | *(none)* | Teams Incoming Webhook URL (from channel Connectors) |
| `db` | `~/.local/share/mqtt-fault-router/faults.db` | SQLite path |
| `dedup_window_sec` | `300` | Suppress duplicate alerts within N seconds |

---

## Fault codes CSV format

```csv
code,description,severity,responsible_tech
TEMP_HIGH,Temperature exceeds maximum threshold,critical,Alice Chen
PRESS_LOW,Pressure below minimum operating level,warning,Bob Martinez
MOTOR_FAULT,Motor drive fault — check inverter,critical,Dave Kim
```

| Column | Required | Values |
|---|---|---|
| `code` | ✅ | Uppercase string, e.g. `TEMP_HIGH` |
| `description` | ✅ | Human-readable fault description |
| `severity` | ❌ | `info` \| `warning` \| `critical` (default: `warning`) |
| `responsible_tech` | ❌ | Name or contact for alerting |

See [`fault_codes.example.csv`](fault_codes.example.csv) for a full example.

---

## Adding machine metadata

Machines are automatically recognised from MQTT `machine_id` fields. To enrich with names and locations, insert directly into the SQLite database:

```bash
sqlite3 ~/.local/share/mqtt-fault-router/faults.db \
  "INSERT OR REPLACE INTO machines VALUES ('pump-001', 'Pump 1', 'Bay A');"
```

Or add a seed script to your startup process.

---

## Mosquitto quick start (local broker for testing)

```bash
# Install Mosquitto
brew install mosquitto        # macOS
sudo apt install mosquitto    # Ubuntu

# Start broker
mosquitto -v

# In another terminal — start the router
MQTT_BROKER_URL=mqtt://localhost:1883 mqtt-fault-router start

# Publish a test fault
mosquitto_pub -h localhost -t factory/pump-001/fault \
  -m '{"machine_id":"pump-001","fault_code":"TEMP_HIGH","value":105.2}'
```

---

## Development

```bash
git clone https://github.com/manik28mar/mqtt-fault-router
cd mqtt-fault-router
npm install
npm test         # 86 tests, fully offline — no broker required
```

---

## License

MIT — see [LICENSE](LICENSE).
