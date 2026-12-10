import type {
  AppUsageSummary,
  Category,
  CategoryBreakdownItem,
  CategorizationRule,
  DailyGoal,
  DailySummary,
  DevicePlatform,
  GoalProgress,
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

/**
 * Computes complete daily analytics (deduplicated totals, focus score, deep work, goals, timeline).
 */
export function buildDailySummary(
  sessions: UsageSession[],
  categories: Category[],
  goals: DailyGoal[],
  date: string,
  timeZone = 'Europe/Paris'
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
      let sec = 0;
      if (goal.targetType === 'kind') {
        if (goal.targetValue === 'productive') sec = productiveSec;
        else if (goal.targetValue === 'distraction') sec = distractionSec;
        else sec = neutralSec;
      } else {
        const catItem = byCategory.find((c) => c.categoryId === goal.targetValue);
        sec = catItem?.deduplicatedSec ?? 0;
      }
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
    timelineBlocks,
  };
}

/**
 * Generates a clean French Markdown report (Prépa daily recap).
 */
export function generateMarkdownReport(summary: DailySummary): string {
  const lines: string[] = [];
  lines.push(`# Rapport Kairos — ${summary.date}`);
  lines.push('');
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
    lines.push('## Par appareil');
    for (const [device, sec] of Object.entries(summary.perDeviceSec)) {
      lines.push(`- **${device}** : ${formatDurationFr(sec)}`);
    }
    lines.push('');
  }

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

  if (summary.topApps.length > 0) {
    lines.push('## Top Applications');
    lines.push('| Application | Durée | Appareils |');
    lines.push('| :--- | ---: | :--- |');
    for (const app of summary.topApps.slice(0, 10)) {
      lines.push(`| ${app.appName} | ${formatDurationFr(app.totalSec)} | ${app.devices.join(', ')} |`);
    }
    lines.push('');
  }

  if (summary.timelineBlocks.length > 0) {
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
