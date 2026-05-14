/**
 * formatter.js — formats enriched alerts into Slack Block Kit and
 * Microsoft Teams Adaptive Card payloads.
 */

const SEVERITY_EMOJI = {
  info:     'ℹ️',
  warning:  '⚠️',
  critical: '🔴',
};

const SEVERITY_COLOR = {
  info:     '#36a64f',   // green
  warning:  '#ff9800',   // amber
  critical: '#d9534f',   // red
};

/** Format severity string for display. */
function severityLabel(s) {
  return (s || 'warning').toUpperCase();
}

// ---------------------------------------------------------------------------
// Slack Block Kit
// ---------------------------------------------------------------------------

/**
 * Build a Slack Block Kit payload for the given alert.
 *
 * @param {import('./enricher.js').EnrichedAlert} alert
 * @returns {object}  Slack API payload ready for POST
 */
export function formatSlack(alert) {
  const emoji = SEVERITY_EMOJI[alert.severity] || '⚠️';
  const color = SEVERITY_COLOR[alert.severity] || '#ff9800';
  const headerText = `${emoji} ${severityLabel(alert.severity)} — ${alert.machineName}`;

  const fields = [
    { type: 'mrkdwn', text: `*Fault Code*\n${alert.faultCode}` },
    { type: 'mrkdwn', text: `*Description*\n${alert.faultDescription}` },
  ];

  if (alert.machineLocation) {
    fields.push({ type: 'mrkdwn', text: `*Location*\n${alert.machineLocation}` });
  }
  if (alert.responsibleTech) {
    fields.push({ type: 'mrkdwn', text: `*Responsible Tech*\n${alert.responsibleTech}` });
  }
  if (alert.value != null) {
    fields.push({ type: 'mrkdwn', text: `*Sensor Value*\n${alert.value}` });
  }

  const lastMaint = alert.lastMaintenanceDate
    ? `${alert.lastMaintenanceDate}${alert.lastMaintenanceNotes ? ` — ${alert.lastMaintenanceNotes}` : ''}`
    : '_No maintenance records_';
  fields.push({ type: 'mrkdwn', text: `*Last Maintenance*\n${lastMaint}` });
  fields.push({ type: 'mrkdwn', text: `*Detected*\n${alert.detectedAt}` });
  fields.push({ type: 'mrkdwn', text: `*Topic*\n\`${alert.topic}\`` });

  return {
    attachments: [
      {
        color,
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: headerText, emoji: true },
          },
          {
            type: 'section',
            fields,
          },
          {
            type: 'divider',
          },
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `Machine ID: \`${alert.machineId}\``,
              },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Microsoft Teams Adaptive Card
// ---------------------------------------------------------------------------

/**
 * Build a Microsoft Teams Incoming Webhook payload using the legacy
 * MessageCard schema (universally supported without connector setup).
 *
 * @param {import('./enricher.js').EnrichedAlert} alert
 * @returns {object}
 */
export function formatTeams(alert) {
  const themeColor = SEVERITY_COLOR[alert.severity] || '#ff9800';
  const emoji = SEVERITY_EMOJI[alert.severity] || '⚠️';

  const facts = [
    { name: 'Fault Code', value: alert.faultCode },
    { name: 'Description', value: alert.faultDescription },
    { name: 'Severity', value: severityLabel(alert.severity) },
  ];

  if (alert.machineLocation) facts.push({ name: 'Location', value: alert.machineLocation });
  if (alert.responsibleTech) facts.push({ name: 'Responsible Tech', value: alert.responsibleTech });
  if (alert.value != null) facts.push({ name: 'Sensor Value', value: String(alert.value) });

  const lastMaint = alert.lastMaintenanceDate
    ? `${alert.lastMaintenanceDate}${alert.lastMaintenanceNotes ? ` — ${alert.lastMaintenanceNotes}` : ''}`
    : 'No maintenance records';
  facts.push({ name: 'Last Maintenance', value: lastMaint });
  facts.push({ name: 'Detected At', value: alert.detectedAt });
  facts.push({ name: 'MQTT Topic', value: alert.topic });

  return {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    themeColor,
    summary: `${emoji} ${severityLabel(alert.severity)}: ${alert.faultCode} on ${alert.machineName}`,
    sections: [
      {
        activityTitle: `${emoji} ${severityLabel(alert.severity)} — ${alert.machineName}`,
        activitySubtitle: `Machine ID: ${alert.machineId}`,
        facts,
        markdown: true,
      },
    ],
  };
}
