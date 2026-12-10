import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GOALS,
  DEFAULT_RULES,
  DEFAULT_SCHEDULE_RULES,
} from '../defaults';
import {
  buildDailySummary,
  categorizeSession,
  computeDeduplicatedDurationSec,
  generateCsvExport,
  generateMarkdownReport,
  sanitizeWindowTitle,
} from '../time';
import type { UsageSession } from '../types';

describe('Kairos Time Analytics & Prépa Reports', () => {
  it('computes deduplicated duration when Lenovo Legion and Tab S7+ overlap', () => {
    // PC: 14:00 -> 15:00 (60 min)
    // Tab S7+: 14:30 -> 15:30 (60 min)
    // True union: 14:00 -> 15:30 = 90 min (5400 sec), NOT 120 min!
    const dedup = computeDeduplicatedDurationSec([
      { startMs: Date.parse('2026-12-10T14:00:00Z'), endMs: Date.parse('2026-12-10T15:00:00Z') },
      { startMs: Date.parse('2026-12-10T14:30:00Z'), endMs: Date.parse('2026-12-10T15:30:00Z') },
      // Separate phone session: 16:00 -> 16:15 (15 min = 900 sec)
      { startMs: Date.parse('2026-12-10T16:00:00Z'), endMs: Date.parse('2026-12-10T16:15:00Z') },
    ]);
    expect(dedup).toBe(5400 + 900);
  });

  it('distinguishes Overleaf from YouTube in Chrome via window title priority rules', () => {
    expect(
      categorizeSession(
        {
          platform: 'windows',
          appId: 'chrome.exe',
          appName: 'Google Chrome',
          windowTitle: 'DM Maths 04 - Overleaf, Online LaTeX Editor - Google Chrome',
        },
        DEFAULT_RULES
      )
    ).toBe('prepa');

    expect(
      categorizeSession(
        {
          platform: 'windows',
          appId: 'chrome.exe',
          appName: 'Google Chrome',
          windowTitle: 'Best clips 2026 - YouTube - Google Chrome',
        },
        DEFAULT_RULES
      )
    ).toBe('media');

    expect(
      categorizeSession(
        {
          platform: 'android',
          appId: 'com.samsung.android.app.notes',
          appName: 'Samsung Notes',
          windowTitle: null,
        },
        DEFAULT_RULES
      )
    ).toBe('notes');

    expect(
      categorizeSession(
        {
          platform: 'android',
          appId: 'com.instagram.android',
          appName: 'Instagram',
          windowTitle: null,
        },
        DEFAULT_RULES
      )
    ).toBe('social');

    expect(
      categorizeSession(
        {
          platform: 'windows',
          appId: 'chrome.exe',
          appName: 'Google Chrome',
          windowTitle: 'Google Gemini - Google Chrome',
        },
        DEFAULT_RULES
      )
    ).toBe('social');

    expect(
      categorizeSession(
        {
          platform: 'android',
          appId: 'com.google.android.apps.bard',
          appName: 'Gemini',
          windowTitle: null,
        },
        DEFAULT_RULES
      )
    ).toBe('social');
  });

  it('masks private window titles locally', () => {
    expect(sanitizeWindowTitle('Navigation privée — Chrome', ['navigation privée'])).toBe(
      '[Masqué — Mode Privé]'
    );
    expect(sanitizeWindowTitle('Overleaf — DM Physique', ['navigation privée'])).toBe(
      'Overleaf — DM Physique'
    );
  });

  it('builds a full multi-device daily summary, Markdown report, and CSV export', () => {
    const sessions: UsageSession[] = [
      {
        id: 's1',
        deviceId: 'pc-1',
        deviceName: 'Lenovo Legion',
        platform: 'windows',
        clientEventId: 'e1',
        startedAt: '2026-12-10T08:00:00.000Z',
        endedAt: '2026-12-10T10:00:00.000Z',
        durationSec: 7200,
        appId: 'chrome.exe',
        appName: 'Google Chrome',
        windowTitle: 'Overleaf — Maths',
        isAfk: false,
        categoryId: 'prepa',
      },
      {
        id: 's2',
        deviceId: 'tab-1',
        deviceName: 'Galaxy Tab S7+',
        platform: 'android',
        clientEventId: 'e2',
        startedAt: '2026-12-10T09:00:00.000Z',
        endedAt: '2026-12-10T10:30:00.000Z',
        durationSec: 5400,
        appId: 'com.samsung.android.app.notes',
        appName: 'Samsung Notes',
        windowTitle: null,
        isAfk: false,
        categoryId: 'notes',
      },
      {
        id: 's3',
        deviceId: 'phone-1',
        deviceName: 'Galaxy S21+',
        platform: 'android',
        clientEventId: 'e3',
        startedAt: '2026-12-10T10:30:00.000Z',
        endedAt: '2026-12-10T11:00:00.000Z',
        durationSec: 1800,
        appId: 'com.instagram.android',
        appName: 'Instagram',
        windowTitle: null,
        isAfk: false,
        categoryId: 'social',
      },
    ];

    const summary = buildDailySummary(
      sessions,
      DEFAULT_CATEGORIES,
      DEFAULT_GOALS,
      '2026-12-10',
      'Europe/Paris',
      DEFAULT_SCHEDULE_RULES
    );

    // Raw: 2h + 1h30 + 30m = 4h (14400s). Deduplicated: 08:00 -> 11:00 = 3h (10800s)
    expect(summary.rawTotalSec).toBe(14400);
    expect(summary.deduplicatedTotalSec).toBe(10800);
    // Productive union: 08:00 -> 10:30 = 2h30 (9000s); Distraction: 30m (1800s)
    expect(summary.productiveSec).toBe(9000);
    expect(summary.distractionSec).toBe(1800);
    // Focus score: 9000 / 10800 = 83%
    expect(summary.focusScore).toBe(83);
    expect(summary.perDeviceSec['Lenovo Legion']).toBe(7200);
    expect(summary.perDeviceSec['Galaxy Tab S7+']).toBe(5400);
    expect(summary.perDeviceSec['Galaxy S21+']).toBe(1800);

    // Phone distraction goal (<= 45 min) is achieved (30 min); Prépa goal (>= 4h) is not yet achieved (2h30)
    const prepaGoal = summary.goalProgress.find((g) => g.goal.id === 'goal-prepa-min');
    const phoneDistGoal = summary.goalProgress.find((g) => g.goal.id === 'goal-phone-distraction-max');
    const pcDistGoal = summary.goalProgress.find((g) => g.goal.id === 'goal-pc-distraction-max');
    expect(prepaGoal?.achieved).toBe(false);
    expect(phoneDistGoal?.achieved).toBe(true);
    expect(phoneDistGoal?.actualMinutes).toBe(30);
    expect(pcDistGoal?.achieved).toBe(true);
    expect(pcDistGoal?.actualMinutes).toBe(0);
    expect(summary.scheduleViolations.length).toBe(2);

    const md = generateMarkdownReport(summary);
    expect(md).toContain('# Rapport Kairos — 2026-12-10');
    expect(md).toContain('Score de focus');
    expect(md).toContain('Lenovo Legion');
    expect(md).toContain('Galaxy Tab S7+');

    const csv = generateCsvExport(sessions);
    expect(csv.startsWith('\uFEFFdate_debut,date_fin')).toBe(true);
    expect(csv).toContain('Samsung Notes');
  });
});
