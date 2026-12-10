import { useEffect, useMemo, useState } from 'react';
import {
  buildDailySummary,
  DEFAULT_SCHEDULE_RULES,
  formatDurationFr,
  type DailySummary,
  type UsageSession,
  type VaultSettings,
} from '@kairos/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchDecryptedSessions } from '@/lib/apiClient';
import { buildDemoSessionsForDate } from '@/lib/demoData';
import type { StoredCredentials } from '@/lib/nativeBridge';

interface Props {
  creds: StoredCredentials;
  settings: VaultSettings;
  onSelectDate: (ymd: string) => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function ymdFromLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function localYmdOfIso(iso: string): string {
  return ymdFromLocalDate(new Date(iso));
}

export function CalendarTab({ creds, settings, onSelectDate }: Props) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0..11
  const [sessions, setSessions] = useState<UsageSession[]>([]);
  const [loading, setLoading] = useState(false);

  const monthLabel = new Date(year, month, 1).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  });

  useEffect(() => {
    let cancelled = false;
    const loadMonth = async () => {
      setLoading(true);
      try {
        const start = new Date(year, month, 1, 0, 0, 0, 0);
        const end = new Date(year, month + 1, 1, 0, 0, 0, 0);

        if (creds.demoMode) {
          const all: UsageSession[] = [];
          const daysInMonth = new Date(year, month + 1, 0).getDate();
          const cap = Math.min(daysInMonth, today.getDate());
          for (let d = 1; d <= cap; d++) {
            const ymd = ymdFromLocalDate(new Date(year, month, d));
            all.push(...buildDemoSessionsForDate(ymd, settings.rules));
          }
          if (!cancelled) setSessions(all);
          return;
        }

        const res = await fetchDecryptedSessions(
          creds,
          start.toISOString(),
          end.toISOString(),
          settings
        );
        if (!cancelled) setSessions(res.sessions);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadMonth();
    return () => {
      cancelled = true;
    };
  }, [creds, settings, year, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const { cells, stats } = useMemo(() => {
    const byDay = new Map<string, UsageSession[]>();
    for (const s of sessions) {
      const k = localYmdOfIso(s.startedAt);
      const arr = byDay.get(k) ?? [];
      arr.push(s);
      byDay.set(k, arr);
    }

    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday-first offset (0 = Mon ... 6 = Sun)
    const leadingBlanks = (firstDay.getDay() + 6) % 7;

    const scheduleRules = settings.scheduleRules ?? DEFAULT_SCHEDULE_RULES;
    const gridCells: Array<{
      ymd: string | null;
      dayNum: number | null;
      summary: DailySummary | null;
      status: 'empty' | 'good' | 'partial' | 'bad';
      hasScheduleAlert: boolean;
    }> = [];

    for (let i = 0; i < leadingBlanks; i++) {
      gridCells.push({ ymd: null, dayNum: null, summary: null, status: 'empty', hasScheduleAlert: false });
    }

    let respectedDays = 0;
    let failedDays = 0;
    let activeDays = 0;
    let totalProdSec = 0;
    let currentStreak = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = ymdFromLocalDate(new Date(year, month, d));
      const daySessions = byDay.get(ymd) ?? [];
      if (daySessions.length === 0) {
        gridCells.push({ ymd, dayNum: d, summary: null, status: 'empty', hasScheduleAlert: false });
        continue;
      }

      const sum = buildDailySummary(
        daySessions,
        settings.categories,
        settings.goals,
        ymd,
        settings.timeZone,
        scheduleRules
      );
      activeDays += 1;
      totalProdSec += sum.productiveSec;

      const hasScheduleAlert = sum.scheduleViolations.some((v) => v.violated);
      const totalGoals = sum.goalProgress.length;
      const achievedGoals = sum.goalProgress.filter((g) => g.achieved).length;

      let status: 'good' | 'partial' | 'bad' = 'good';
      if (totalGoals > 0) {
        if (achievedGoals === totalGoals && !hasScheduleAlert) {
          status = 'good';
          respectedDays += 1;
          currentStreak += 1;
        } else if (achievedGoals === 0 || hasScheduleAlert) {
          status = 'bad';
          failedDays += 1;
          currentStreak = 0;
        } else {
          status = 'partial';
          failedDays += 1;
          currentStreak = 0;
        }
      } else if (hasScheduleAlert) {
        status = 'bad';
        failedDays += 1;
        currentStreak = 0;
      } else {
        respectedDays += 1;
        currentStreak += 1;
      }

      gridCells.push({ ymd, dayNum: d, summary: sum, status, hasScheduleAlert });
    }

    return {
      cells: gridCells,
      stats: {
        activeDays,
        respectedDays,
        failedDays,
        avgProdSec: activeDays > 0 ? Math.round(totalProdSec / activeDays) : 0,
        currentStreak,
      },
    };
  }, [sessions, year, month, settings]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(year, month + delta, 1);
    setYear(dt.getFullYear());
    setMonth(dt.getMonth());
  };

  return (
    <div className="space-y-4">
      {/* Header & Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-white">Calendrier & Historique</h1>
          <p className="text-xs text-zinc-500">
            Vert : objectifs respectés · Rouge : objectif manqué ou usage trop tôt / tardif.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-[#0e0e11] border border-zinc-800 rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-xs font-medium text-zinc-100 capitalize min-w-[130px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Month Summary Strip */}
      <div className="rounded-xl glass-card grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800/80">
        <div className="p-4">
          <div className="text-[11px] text-zinc-500">Moyenne Prépa / jour</div>
          <div className="text-xl font-semibold tabular-nums text-white mt-0.5">
            {loading ? '…' : formatDurationFr(stats.avgProdSec)}
          </div>
        </div>
        <div className="p-4 border-l border-zinc-800/80 sm:border-l-0">
          <div className="text-[11px] text-zinc-500">Jours respectés</div>
          <div className="text-xl font-semibold tabular-nums text-emerald-400 mt-0.5">
            {stats.respectedDays}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] text-zinc-500">Jours non respectés</div>
          <div className="text-xl font-semibold tabular-nums text-red-400 mt-0.5">
            {stats.failedDays}
          </div>
        </div>
        <div className="p-4 border-l border-zinc-800/80 sm:border-l-0">
          <div className="text-[11px] text-zinc-500">Série en cours</div>
          <div className="text-xl font-semibold tabular-nums text-white mt-0.5">
            {stats.currentStreak} j
          </div>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="rounded-xl glass-card p-3 sm:p-5">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
          {WEEKDAYS.map((w) => (
            <div key={w} className="text-center text-[10px] font-medium uppercase text-zinc-500 py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {cells.map((cell, idx) => {
            if (!cell.ymd || cell.dayNum === null) {
              return <div key={`blank-${idx}`} className="h-16 sm:h-20 rounded-lg bg-transparent" />;
            }

            const styleMap = {
              empty: 'bg-[#08080a] border-zinc-900 text-zinc-600 hover:border-zinc-700',
              good: 'bg-emerald-950/40 border-emerald-700/50 text-zinc-100 hover:border-emerald-500',
              partial: 'bg-amber-950/35 border-amber-700/50 text-zinc-100 hover:border-amber-500',
              bad: 'bg-red-950/45 border-red-700/60 text-zinc-100 hover:border-red-500',
            };

            return (
              <button
                key={cell.ymd}
                type="button"
                onClick={() => onSelectDate(cell.ymd!)}
                className={`h-16 sm:h-20 rounded-lg border p-1.5 sm:p-2 flex flex-col justify-between text-left transition ${styleMap[cell.status]}`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-mono font-semibold tabular-nums">{cell.dayNum}</span>
                  {cell.hasScheduleAlert && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-red-400"
                      title="Usage trop tôt ou trop tard"
                    />
                  )}
                </div>

                {cell.summary ? (
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10px] sm:text-[11px] font-mono tabular-nums font-medium truncate text-zinc-200">
                      {formatDurationFr(cell.summary.productiveSec)}
                    </div>
                    {cell.summary.focusScore !== null && (
                      <div className="text-[9px] sm:text-[10px] font-mono text-zinc-400 hidden sm:block">
                        {cell.summary.focusScore}% focus
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-[9px] text-zinc-700">—</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
