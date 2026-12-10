import type {
  AppUsageSummary,
  Category,
  CategoryBreakdownItem,
  CategorizationRule,
  DailyGoal,
  DailySummary,
  DevicePlatform,
  GoalDeviceScope,
  GoalProgress,
  ReportExportOptions,
  ScheduleRule,
  ScheduleViolation,
  TimeInterval,
  TimelineBlock,
  UsageSession,
} from './types';

/**
 * Computes the true union duration (in seconds) of possibly overlapping time intervals.
 * Essential when the user uses Lenovo Legion + Galaxy Tab S7+ simultaneously.
 */
export function computeDeduplicatedDurationSec(intervals: TimeInterval[]): number {
  const valid = intervals
    .filter((i) => Number.isFinite(i.startMs) && Number.isFinite(i.endMs) && i.endMs > i.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length === 0) return 0;

  let totalMs = 0;
  let curStart = valid[0]!.startMs;
  let curEnd = valid[0]!.endMs;

  for (let i = 1; i < valid.length; i++) {
    const next = valid[i]!;
    if (next.startMs <= curEnd) {
      if (next.endMs > curEnd) curEnd = next.endMs;
    } else {
      totalMs += curEnd - curStart;
      curStart = next.startMs;
      curEnd = next.endMs;
    }
  }
  totalMs += curEnd - curStart;

  return Math.round(totalMs / 1000);
}

function matchesPattern(value: string | null | undefined, pattern: string): boolean {
  if (!value) return false;
  const trimmed = pattern.trim();
  if (!trimmed) return false;

  if (trimmed.startsWith('/') && trimmed.endsWith('/') && trimmed.length > 2) {
    try {
      const regex = new RegExp(trimmed.slice(1, -1), 'i');
      return regex.test(value);
    } catch {
      return false;
    }
  }
  return value.toLowerCase().includes(trimmed.toLowerCase());
}

/**
 * Evaluates categorization rules by descending priority and returns the winning categoryId.
 */
export function categorizeSession(
  input: {
    platform?: DevicePlatform;
    appId: string;
    appName: string;
    windowTitle: string | null;
  },
  rules: CategorizationRule[],
  fallbackCategoryId = 'other'
): string {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority);

  for (const rule of sorted) {
    if (rule.platform !== 'all' && input.platform && rule.platform !== input.platform) {
      continue;
    }
    const hasApp = Boolean(rule.appPattern?.trim());
    const hasTitle = Boolean(rule.titlePattern?.trim());
    if (!hasApp && !hasTitle) continue;

    const appOk = !hasApp
      ? true
      : matchesPattern(input.appId, rule.appPattern!) ||
        matchesPattern(input.appName, rule.appPattern!);

    const titleOk = !hasTitle ? true : matchesPattern(input.windowTitle, rule.titlePattern!);

    if (appOk && titleOk) {
      return rule.categoryId;
    }
  }

  return fallbackCategoryId;
}

/**
 * Masks sensitive window titles locally before encryption/upload.
 */
export function sanitizeWindowTitle(
  windowTitle: string | null,
  maskKeywords: string[]
): string | null {
  if (!windowTitle) return null;
  const lower = windowTitle.toLowerCase();
  for (const kw of maskKeywords) {
    const clean = kw.trim().toLowerCase();
    if (clean && lower.includes(clean)) {
      return '[Masqué — Mode Privé]';
    }
  }
  return windowTitle;
}

/**
 * Formats seconds as concise French duration (e.g. "2h 14min", "38 min", "< 1 min").
 */
export function formatDurationFr(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return '0 min';
  if (s < 60) return `${s} s`;
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${String(mins).padStart(2, '0')}min`;
}

function getLocalHour(isoDate: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hour12: false,
    timeZone,
  }).formatToParts(new Date(isoDate));
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const parsed = Number.parseInt(hourStr, 10);
  return parsed === 24 ? 0 : parsed;
}

function formatLocalHm(isoDate: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(isoDate));
}

/**
 * Groups consecutive sessions of the same category (gap <= maxGapSec) into readable report blocks.
 */
export function buildTimelineBlocks(
  sessions: UsageSession[],
  categoryMap: Map<string, Category>,
  maxGapSec = 180
): TimelineBlock[] {
  const active = sessions
    .filter((s) => !s.isAfk && s.durationSec > 0)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

  if (active.length === 0) return [];

  interface Accumulator {
    startMs: number;
    endMs: number;
    categoryId: string;
    devices: Set<string>;
    appDurations: Map<string, number>;
  }

  const groups: Accumulator[] = [];

  for (const s of active) {
    const startMs = Date.parse(s.startedAt);
    const endMs = Date.parse(s.endedAt);
    const last = groups[groups.length - 1];

    if (last && last.categoryId === s.categoryId && startMs - last.endMs <= maxGapSec * 1000) {
      last.endMs = Math.max(last.endMs, endMs);
      last.devices.add(s.deviceName ?? s.deviceId);
      last.appDurations.set(s.appName, (last.appDurations.get(s.appName) ?? 0) + s.durationSec);
    } else {
      const appDurations = new Map<string, number>();
      appDurations.set(s.appName, s.durationSec);
      groups.push({
        startMs,
        endMs,
        categoryId: s.categoryId,
        devices: new Set([s.deviceName ?? s.deviceId]),
        appDurations,
      });
    }
  }

  return groups.map((g) => {
    const cat = categoryMap.get(g.categoryId);
    const topApps = [...g.appDurations.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);

    return {
      startedAt: new Date(g.startMs).toISOString(),
      endedAt: new Date(g.endMs).toISOString(),
      durationSec: Math.round((g.endMs - g.startMs) / 1000),
      categoryId: g.categoryId,
      categoryName: cat?.name ?? 'Autre',
      kind: cat?.kind ?? 'neutral',
      devices: [...g.devices],
      topApps,
    };
  });
}

function getLocalMinuteOfDay(isoDate: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).formatToParts(new Date(isoDate));
  const hRaw = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10);
  const mRaw = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  const h = hRaw === 24 ? 0 : hRaw;
  return h * 60 + mRaw;
}

function parseHmToMinutes(hm: string): number {
  const [hStr, mStr] = hm.split(':');
  const h = Math.max(0, Math.min(23, Number.parseInt(hStr ?? '0', 10) || 0));
  const m = Math.max(0, Math.min(59, Number.parseInt(mStr ?? '0', 10) || 0));
  return h * 60 + m;
}

export function matchesDeviceScope(
  session: Pick<UsageSession, 'platform' | 'deviceName'>,
  scope?: GoalDeviceScope
): boolean {
  if (!scope || scope === 'all') return true;
  const nameLower = (session.deviceName ?? '').toLowerCase();
  const isTablet = nameLower.includes('tab') || nameLower.includes('ipad');
  if (scope === 'windows') return session.platform === 'windows';
  if (scope === 'tablet') return session.platform === 'android' && isTablet;
  if (scope === 'phone') return session.platform === 'android' && !isTablet;
  return true;
}

/**
 * Computes complete daily analytics (deduplicated totals, focus score, deep work, goals, schedule rules, timeline).
 */
export function buildDailySummary(
  sessions: UsageSession[],
  categories: Category[],
  goals: DailyGoal[],
  date: string,
  timeZone = 'Europe/Paris',
  scheduleRules: ScheduleRule[] = []
): DailySummary {
  const categoryMap = new Map<string, Category>(categories.map((c) => [c.id, c]));
  const active = sessions
    .filter((s) => !s.isAfk && s.durationSec > 0)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));

  const allIntervals: TimeInterval[] = [];
  const perDeviceIntervals = new Map<string, TimeInterval[]>();
  const byCategoryIntervals = new Map<string, TimeInterval[]>();
  const byCategoryRawSec = new Map<string, number>();
  const byKindIntervals: Record<'productive' | 'neutral' | 'distraction', TimeInterval[]> = {
    productive: [],
    neutral: [],
    distraction: [],
  };

  const appMap = new Map<string, { appId: string; appName: string; categoryId: string; totalSec: number; devices: Set<string> }>();
  const hourlyProductiveSec = new Array<number>(24).fill(0);
  const hourlyDistractionSec = new Array<number>(24).fill(0);

  let rawTotalSec = 0;
  let contextSwitches = 0;
  let prevAppKey: string | null = null;

  for (const s of active) {
    const startMs = Date.parse(s.startedAt);
    const endMs = Date.parse(s.endedAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    const interval: TimeInterval = { startMs, endMs };
    const durationSec = Math.round((endMs - startMs) / 1000);
    rawTotalSec += durationSec;
    allIntervals.push(interval);

    const devKey = s.deviceName ?? s.deviceId;
    const devArr = perDeviceIntervals.get(devKey) ?? [];
    devArr.push(interval);
    perDeviceIntervals.set(devKey, devArr);

    const cat = categoryMap.get(s.categoryId) ?? {
      id: s.categoryId,
      name: 'Autre',
      color: '#64748B',
      kind: 'neutral' as const,
    };

    const catArr = byCategoryIntervals.get(cat.id) ?? [];
    catArr.push(interval);
    byCategoryIntervals.set(cat.id, catArr);
    byCategoryRawSec.set(cat.id, (byCategoryRawSec.get(cat.id) ?? 0) + durationSec);

    byKindIntervals[cat.kind].push(interval);

    const hour = getLocalHour(s.startedAt, timeZone);
    if (cat.kind === 'productive') {
      hourlyProductiveSec[hour] = (hourlyProductiveSec[hour] ?? 0) + durationSec;
    } else if (cat.kind === 'distraction') {
      hourlyDistractionSec[hour] = (hourlyDistractionSec[hour] ?? 0) + durationSec;
    }

    const appKey = `${s.appId}::${s.appName}`;
    if (prevAppKey && prevAppKey !== appKey) {
      contextSwitches += 1;
    }
    prevAppKey = appKey;

    const existingApp = appMap.get(appKey);
    if (existingApp) {
      existingApp.totalSec += durationSec;
      existingApp.devices.add(devKey);
    } else {
      appMap.set(appKey, {
        appId: s.appId,
        appName: s.appName,
        categoryId: cat.id,
        totalSec: durationSec,
        devices: new Set([devKey]),
      });
    }
  }

  const deduplicatedTotalSec = computeDeduplicatedDurationSec(allIntervals);
  const productiveSec = computeDeduplicatedDurationSec(byKindIntervals.productive);
  const neutralSec = computeDeduplicatedDurationSec(byKindIntervals.neutral);
  const distractionSec = computeDeduplicatedDurationSec(byKindIntervals.distraction);

  const focusDenom = productiveSec + distractionSec;
  const focusScore = focusDenom > 0 ? Math.round((productiveSec / focusDenom) * 100) : null;

  const perDeviceSec: Record<string, number> = {};
  for (const [dev, intervals] of perDeviceIntervals.entries()) {
    perDeviceSec[dev] = computeDeduplicatedDurationSec(intervals);
  }

  const byCategory: CategoryBreakdownItem[] = [...byCategoryIntervals.entries()]
    .map(([categoryId, intervals]) => {
      const cat = categoryMap.get(categoryId);
      const deduplicatedSec = computeDeduplicatedDurationSec(intervals);
      const totalSec = byCategoryRawSec.get(categoryId) ?? deduplicatedSec;
      return {
        categoryId,
        categoryName: cat?.name ?? 'Autre',
        color: cat?.color ?? '#64748B',
        kind: cat?.kind ?? 'neutral',
        totalSec,
        deduplicatedSec,
        percentage: deduplicatedTotalSec > 0 ? Math.round((deduplicatedSec / deduplicatedTotalSec) * 100) : 0,
      };
    })
    .sort((a, b) => b.deduplicatedSec - a.deduplicatedSec);

  const topApps: AppUsageSummary[] = [...appMap.values()]
    .map((a) => ({
      appId: a.appId,
      appName: a.appName,
      categoryId: a.categoryId,
      totalSec: a.totalSec,
      devices: [...a.devices],
    }))
    .sort((a, b) => b.totalSec - a.totalSec)
    .slice(0, 15);

  const timelineBlocks = buildTimelineBlocks(active, categoryMap);
  const longestDeepWorkSec = timelineBlocks
    .filter((b) => b.kind === 'productive')
    .reduce((max, b) => Math.max(max, b.durationSec), 0);

  const goalProgress: GoalProgress[] = goals
    .filter((g) => g.enabled)
    .map((goal) => {
      const matchingIntervals: TimeInterval[] = [];
      for (const s of active) {
        if (!matchesDeviceScope(s, goal.deviceScope)) continue;
        const cat = categoryMap.get(s.categoryId);
        const kind = cat?.kind ?? 'neutral';
        const targetMatch =
          goal.targetType === 'kind'
            ? kind === goal.targetValue
            : s.categoryId === goal.targetValue;
        if (!targetMatch) continue;
        const startMs = Date.parse(s.startedAt);
        const endMs = Date.parse(s.endedAt);
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
          matchingIntervals.push({ startMs, endMs });
        }
      }
      const sec = computeDeduplicatedDurationSec(matchingIntervals);
      const actualMinutes = Math.round(sec / 60);
      const achieved =
        goal.mode === 'min'
          ? actualMinutes >= goal.targetMinutes
          : actualMinutes <= goal.targetMinutes;
      const progressPercent =
        goal.targetMinutes > 0
          ? Math.min(100, Math.round((actualMinutes / goal.targetMinutes) * 100))
          : 100;

      return { goal, actualMinutes, progressPercent, achieved };
    });

  const scheduleViolations: ScheduleViolation[] = scheduleRules
    .filter((r) => r.enabled)
    .map((rule) => {
      const cutoffMin = parseHmToMinutes(rule.cutoffTime);
      const violatingIntervals: TimeInterval[] = [];
      const examples: string[] = [];

      for (const s of active) {
        if (!matchesDeviceScope(s, rule.deviceScope)) continue;
        const cat = categoryMap.get(s.categoryId);
        const kind = cat?.kind ?? 'neutral';
        if (rule.kindFilter !== 'all' && kind !== rule.kindFilter) continue;

        const startMin = getLocalMinuteOfDay(s.startedAt, timeZone);
        const endMin = getLocalMinuteOfDay(s.endedAt, timeZone);

        const matchesTime =
          rule.type === 'too_early'
            ? startMin < cutoffMin
            : startMin >= cutoffMin || endMin >= cutoffMin;

        if (matchesTime) {
          const startMs = Date.parse(s.startedAt);
          const endMs = Date.parse(s.endedAt);
          if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
            violatingIntervals.push({ startMs, endMs });
            if (examples.length < 4) {
              examples.push(
                `${formatLocalHm(s.startedAt, timeZone)} ${s.appName} (${s.deviceName ?? s.deviceId})`
              );
            }
          }
        }
      }

      const totalMinutes = Math.round(computeDeduplicatedDurationSec(violatingIntervals) / 60);
      return {
        rule,
        totalMinutes,
        violated: totalMinutes >= Math.max(1, rule.thresholdMinutes),
        examples,
      };
    });

  return {
    date,
    timeZone,
    rawTotalSec,
    deduplicatedTotalSec,
    productiveSec,
    neutralSec,
    distractionSec,
    focusScore,
    longestDeepWorkSec,
    contextSwitches,
    perDeviceSec,
    byCategory,
    topApps,
    hourlyProductiveMin: hourlyProductiveSec.map((s) => Math.round(s / 60)),
    hourlyDistractionMin: hourlyDistractionSec.map((s) => Math.round(s / 60)),
    goalProgress,
    scheduleViolations,
    timelineBlocks,
  };
}

/**
 * Generates a clean French Markdown report (Prépa daily recap) with optional sections & comparison.
 */
export function generateMarkdownReport(
  summary: DailySummary,
  options?: Partial<ReportExportOptions>,
  previousSummary?: DailySummary | null
): string {
  const opts: ReportExportOptions = {
    includeSummary: true,
    includeComparison: true,
    includeCharts: true,
    includeGoalsAndSchedule: true,
    includeTopApps: true,
    includeTimeline: true,
    ...options,
  };

  const lines: string[] = [];
  lines.push(`# Rapport Kairos — ${summary.date}`);
  lines.push('');

  if (opts.includeSummary) {
    lines.push('## Synthèse');
    lines.push(`- **Temps réel dédupliqué (multi-appareils)** : ${formatDurationFr(summary.deduplicatedTotalSec)}`);
    lines.push(`- **Temps cumulé brut** : ${formatDurationFr(summary.rawTotalSec)}`);
    lines.push(`- **Travail / Prépa** : ${formatDurationFr(summary.productiveSec)}`);
    lines.push(`- **Distraction** : ${formatDurationFr(summary.distractionSec)}`);
    lines.push(`- **Score de focus** : ${summary.focusScore !== null ? `${summary.focusScore} %` : 'N/A'}`);
    lines.push(`- **Plus longue session Deep Work** : ${formatDurationFr(summary.longestDeepWorkSec)}`);
    lines.push(`- **Changements de contexte** : ${summary.contextSwitches}`);
    lines.push('');

    if (Object.keys(summary.perDeviceSec).length > 0) {
      lines.push('### Par appareil');
      for (const [device, sec] of Object.entries(summary.perDeviceSec)) {
        lines.push(`- **${device}** : ${formatDurationFr(sec)}`);
      }
      lines.push('');
    }
  }

  if (opts.includeComparison && previousSummary) {
    const deltaProd = summary.productiveSec - previousSummary.productiveSec;
    const deltaDist = summary.distractionSec - previousSummary.distractionSec;
    const fmtDelta = (sec: number) => `${sec >= 0 ? '+' : '-'}${formatDurationFr(Math.abs(sec))}`;
    lines.push(`## Comparaison vs ${previousSummary.date}`);
    lines.push(`- **Travail / Prépa** : ${fmtDelta(deltaProd)}`);
    lines.push(`- **Distractions** : ${fmtDelta(deltaDist)}`);
    if (summary.focusScore !== null && previousSummary.focusScore !== null) {
      const df = summary.focusScore - previousSummary.focusScore;
      lines.push(`- **Score de focus** : ${df >= 0 ? '+' : ''}${df} pts`);
    }
    lines.push('');
  }

  if (opts.includeCharts) {
    lines.push('## Activité horaire (graphique)');
    lines.push('```text');
    for (let h = 6; h < 24; h++) {
      const p = summary.hourlyProductiveMin[h] ?? 0;
      const d = summary.hourlyDistractionMin[h] ?? 0;
      if (p === 0 && d === 0) continue;
      const pBar = '█'.repeat(Math.min(20, Math.round(p / 3)));
      const dBar = '░'.repeat(Math.min(20, Math.round(d / 3)));
      lines.push(`${String(h).padStart(2, '0')}h | ${pBar}${dBar} (${p}m Prépa / ${d}m Distr.)`);
    }
    lines.push('```');
    lines.push('');
  }

  if (opts.includeGoalsAndSchedule) {
    if (summary.goalProgress.length > 0) {
      lines.push('## Objectifs du jour');
      for (const gp of summary.goalProgress) {
        const icon = gp.achieved ? '✅' : '❌';
        const op = gp.goal.mode === 'min' ? '≥' : '≤';
        lines.push(
          `- ${icon} **${gp.goal.label}** : ${formatDurationFr(gp.actualMinutes * 60)} (objectif ${op} ${formatDurationFr(gp.goal.targetMinutes * 60)})`
        );
      }
      lines.push('');
    }
    if (summary.scheduleViolations.length > 0) {
      lines.push('## Règles horaires (trop tôt / trop tard)');
      for (const sv of summary.scheduleViolations) {
        const icon = sv.violated ? '⚠️' : '✅';
        lines.push(
          `- ${icon} **${sv.rule.label}** : ${sv.totalMinutes} min${sv.examples.length > 0 ? ` (${sv.examples.join(', ')})` : ''}`
        );
      }
      lines.push('');
    }
  }

  if (opts.includeTopApps && summary.topApps.length > 0) {
    lines.push('## Top Applications');
    lines.push('| Application | Durée | Appareils |');
    lines.push('| :--- | ---: | :--- |');
    for (const app of summary.topApps.slice(0, 10)) {
      lines.push(`| ${app.appName} | ${formatDurationFr(app.totalSec)} | ${app.devices.join(', ')} |`);
    }
    lines.push('');
  }

  if (opts.includeTimeline && summary.timelineBlocks.length > 0) {
    lines.push('## Journal Chronologique');
    for (const b of summary.timelineBlocks) {
      const start = formatLocalHm(b.startedAt, summary.timeZone);
      const end = formatLocalHm(b.endedAt, summary.timeZone);
      lines.push(
        `- **${start}–${end}** (${formatDurationFr(b.durationSec)}) — *${b.categoryName}* : ${b.topApps.join(', ')} [${b.devices.join(' + ')}]`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r;]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates an Excel-friendly UTF-8 CSV (with BOM) of decrypted sessions.
 */
export function generateCsvExport(sessions: UsageSession[]): string {
  const header = ['date_debut', 'date_fin', 'duree_sec', 'appareil', 'plateforme', 'application', 'app_id', 'titre_fenetre', 'categorie'];
  const rows = sessions.map((s) =>
    [
      s.startedAt,
      s.endedAt,
      String(s.durationSec),
      s.deviceName ?? s.deviceId,
      s.platform ?? '',
      s.appName,
      s.appId,
      s.windowTitle ?? '',
      s.categoryId,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}
