import { describe, it, expect } from 'vitest';
import { formatSlack, formatTeams } from '../src/formatter.js';

/** @type {import('../src/enricher.js').EnrichedAlert} */
const BASE_ALERT = {
  machineId:            'pump-001',
  machineName:          'Pump 1',
  machineLocation:      'Bay A',
  faultCode:            'TEMP_HIGH',
  faultDescription:     'Temperature exceeds threshold',
  severity:             'critical',
  responsibleTech:      'Alice Chen',
  lastMaintenanceDate:  '2026-04-15',
  lastMaintenanceNotes: 'Monthly PM',
  value:                97.5,
  detectedAt:           '2026-05-10T14:32:00.000Z',
  topic:                'factory/pump-001/fault',
};

// ---------------------------------------------------------------------------
// Slack Block Kit
// ---------------------------------------------------------------------------

describe('formatSlack', () => {
  it('returns an object with attachments array', () => {
    const payload = formatSlack(BASE_ALERT);
    expect(payload.attachments).toBeInstanceOf(Array);
    expect(payload.attachments.length).toBe(1);
  });

  it('uses red color for critical severity', () => {
    const payload = formatSlack({ ...BASE_ALERT, severity: 'critical' });
    expect(payload.attachments[0].color).toBe('#d9534f');
  });

  it('uses amber color for warning severity', () => {
    const payload = formatSlack({ ...BASE_ALERT, severity: 'warning' });
    expect(payload.attachments[0].color).toBe('#ff9800');
  });

  it('uses green color for info severity', () => {
    const payload = formatSlack({ ...BASE_ALERT, severity: 'info' });
    expect(payload.attachments[0].color).toBe('#36a64f');
  });

  it('header block contains machine name', () => {
    const payload = formatSlack(BASE_ALERT);
    const blocks = payload.attachments[0].blocks;
    const header = blocks.find((b) => b.type === 'header');
    expect(header.text.text).toContain('Pump 1');
  });

  it('header block contains severity', () => {
    const payload = formatSlack(BASE_ALERT);
    const blocks = payload.attachments[0].blocks;
    const header = blocks.find((b) => b.type === 'header');
    expect(header.text.text).toContain('CRITICAL');
  });

  it('section fields include fault code', () => {
    const payload = formatSlack(BASE_ALERT);
    const fields = payload.attachments[0].blocks
      .find((b) => b.type === 'section')
      ?.fields || [];
    const hasCode = fields.some((f) => f.text.includes('TEMP_HIGH'));
    expect(hasCode).toBe(true);
  });

  it('section fields include responsible tech', () => {
    const payload = formatSlack(BASE_ALERT);
    const allText = JSON.stringify(payload);
    expect(allText).toContain('Alice Chen');
  });

  it('section fields include last maintenance date', () => {
    const payload = formatSlack(BASE_ALERT);
    const allText = JSON.stringify(payload);
    expect(allText).toContain('2026-04-15');
  });

  it('includes sensor value when present', () => {
    const payload = formatSlack({ ...BASE_ALERT, value: 97.5 });
    const allText = JSON.stringify(payload);
    expect(allText).toContain('97.5');
  });

  it('omits sensor value field when value is null', () => {
    const payload = formatSlack({ ...BASE_ALERT, value: null });
    const fields = payload.attachments[0].blocks
      .find((b) => b.type === 'section')
      ?.fields || [];
    const hasSensorField = fields.some((f) => f.text.includes('Sensor Value'));
    expect(hasSensorField).toBe(false);
  });

  it('shows no maintenance message when lastMaintenanceDate is null', () => {
    const payload = formatSlack({ ...BASE_ALERT, lastMaintenanceDate: null, lastMaintenanceNotes: null });
    const allText = JSON.stringify(payload);
    expect(allText).toContain('No maintenance records');
  });
});

// ---------------------------------------------------------------------------
// Teams MessageCard
// ---------------------------------------------------------------------------

describe('formatTeams', () => {
  it('returns a MessageCard type', () => {
    const payload = formatTeams(BASE_ALERT);
    expect(payload['@type']).toBe('MessageCard');
    expect(payload['@context']).toBeTruthy();
  });

  it('themeColor is red for critical', () => {
    const payload = formatTeams({ ...BASE_ALERT, severity: 'critical' });
    expect(payload.themeColor).toBe('#d9534f');
  });

  it('themeColor is amber for warning', () => {
    const payload = formatTeams({ ...BASE_ALERT, severity: 'warning' });
    expect(payload.themeColor).toBe('#ff9800');
  });

  it('summary contains fault code and machine name', () => {
    const payload = formatTeams(BASE_ALERT);
    expect(payload.summary).toContain('TEMP_HIGH');
    expect(payload.summary).toContain('Pump 1');
  });

  it('sections contains facts array', () => {
    const payload = formatTeams(BASE_ALERT);
    expect(payload.sections[0].facts).toBeInstanceOf(Array);
  });

  it('facts include fault code entry', () => {
    const payload = formatTeams(BASE_ALERT);
    const facts = payload.sections[0].facts;
    const codeFact = facts.find((f) => f.name === 'Fault Code');
    expect(codeFact?.value).toBe('TEMP_HIGH');
  });

  it('facts include responsible tech', () => {
    const payload = formatTeams(BASE_ALERT);
    const facts = payload.sections[0].facts;
    const techFact = facts.find((f) => f.name === 'Responsible Tech');
    expect(techFact?.value).toBe('Alice Chen');
  });

  it('facts include last maintenance', () => {
    const payload = formatTeams(BASE_ALERT);
    const allText = JSON.stringify(payload);
    expect(allText).toContain('2026-04-15');
  });

  it('activityTitle contains machine name and severity', () => {
    const payload = formatTeams(BASE_ALERT);
    expect(payload.sections[0].activityTitle).toContain('Pump 1');
    expect(payload.sections[0].activityTitle).toContain('CRITICAL');
  });

  it('shows no maintenance message when null', () => {
    const payload = formatTeams({ ...BASE_ALERT, lastMaintenanceDate: null, lastMaintenanceNotes: null });
    const allText = JSON.stringify(payload);
    expect(allText).toContain('No maintenance records');
  });
});
