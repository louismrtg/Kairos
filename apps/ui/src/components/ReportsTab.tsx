import { useState } from 'react';
import {
  formatDurationFr,
  generateCsvExport,
  generateMarkdownReport,
  type DailySummary,
  type ReportExportOptions,
  type UsageSession,
} from '@kairos/shared';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Printer,
  XCircle,
} from 'lucide-react';
import { HourlyChart } from '@/components/HourlyChart';
import { exportTextFileNative, printReportPdf } from '@/lib/nativeBridge';

interface Props {
  summary: DailySummary;
  previousSummary: DailySummary | null;
  sessions: UsageSession[];
}

function formatHm(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatDeltaSec(delta: number): string {
  if (delta === 0) return '=';
  return `${delta > 0 ? '+' : '-'}${formatDurationFr(Math.abs(delta))}`;
}

export function ReportsTab({ summary, previousSummary, sessions }: Props) {
  const [opts, setOpts] = useState<ReportExportOptions>({
    includeSummary: true,
    includeComparison: true,
    includeCharts: true,
    includeGoalsAndSchedule: true,
    includeTopApps: true,
    includeTimeline: true,
  });
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const toggle = (key: keyof ReportExportOptions) => {
    setOpts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportMarkdown = async () => {
    try {
      const md = generateMarkdownReport(summary, opts, previousSummary);
      const msg = await exportTextFileNative(
        `kairos-rapport-${summary.date}.md`,
        md,
        'text/markdown'
      );
      setExportNotice(msg);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Erreur export Markdown');
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = generateCsvExport(sessions);
      const msg = await exportTextFileNative(
        `kairos-sessions-${summary.date}.csv`,
        csv,
        'text/csv'
      );
      setExportNotice(msg);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Erreur export CSV');
    }
  };

  const handlePrintPdf = () => {
    printReportPdf(`Kairos-Rapport-${summary.date}`);
  };

  const toggles: Array<{ key: keyof ReportExportOptions; label: string }> = [
    { key: 'includeSummary', label: 'Synthèse' },
    { key: 'includeComparison', label: 'Comparaison veille' },
    { key: 'includeCharts', label: 'Graphiques' },
    { key: 'includeGoalsAndSchedule', label: 'Objectifs & Horaires' },
    { key: 'includeTopApps', label: 'Top Apps' },
    { key: 'includeTimeline', label: 'Journal horaire' },
  ];

  return (
    <div className="space-y-4">
      {/* Export Controls + Section Selector */}
      <div className="rounded-xl glass-card p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Exporter le rapport — {summary.date}</h2>
            <p className="text-xs text-zinc-500">
              Choisis les sections à inclure dans ton PDF ou fichier Markdown.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Exporter PDF
            </button>
            <button
              type="button"
              onClick={() => void handleExportMarkdown()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-100 transition"
            >
              <FileText className="w-3.5 h-3.5 text-zinc-400" />
              Markdown (.md)
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-100 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-400" />
              CSV (Excel)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-900">
          {toggles.map((item) => (
            <label
              key={item.key}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#050507] border border-zinc-800 text-xs text-zinc-300 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={opts[item.key]}
                onChange={() => toggle(item.key)}
                className="rounded border-zinc-700 bg-zinc-900"
              />
              {item.label}
            </label>
          ))}
        </div>

        {exportNotice && (
          <div className="rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-zinc-200 flex items-center justify-between">
            <span>{exportNotice}</span>
            <button
              type="button"
              onClick={() => setExportNotice(null)}
              className="text-zinc-500 hover:text-white ml-2"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* Printable Report Sheet */}
      <div className="rounded-xl glass-card p-5 sm:p-6 space-y-6 print-card">
        <div className="flex items-start justify-between border-b border-zinc-800 pb-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-widest text-zinc-500">
              Kairos · Bilan Prépa
            </div>
            <h1 className="text-xl font-bold text-white print-text-dark mt-0.5">
              Journée du {summary.date}
            </h1>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold tabular-nums text-white print-text-dark">
              {summary.focusScore !== null ? `${summary.focusScore}%` : '—'}
            </div>
            <div className="text-[11px] text-zinc-500 print-text-muted">Score Focus</div>
          </div>
        </div>

        {/* Summary */}
        {opts.includeSummary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg bg-[#050507] border border-zinc-800 p-3 print-card">
              <div className="text-[11px] text-zinc-500 print-text-muted">Temps réel</div>
              <div className="text-lg font-semibold tabular-nums text-white print-text-dark mt-0.5">
                {formatDurationFr(summary.deduplicatedTotalSec)}
              </div>
              <div className="text-[10px] text-zinc-500">
                Brut : {formatDurationFr(summary.rawTotalSec)}
              </div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-zinc-800 p-3 print-card">
              <div className="text-[11px] text-zinc-500 print-text-muted">Travail / Prépa</div>
              <div className="text-lg font-semibold tabular-nums text-blue-400 print-text-dark mt-0.5">
                {formatDurationFr(summary.productiveSec)}
              </div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-zinc-800 p-3 print-card">
              <div className="text-[11px] text-zinc-500 print-text-muted">Distractions</div>
              <div className="text-lg font-semibold tabular-nums text-red-400 print-text-dark mt-0.5">
                {formatDurationFr(summary.distractionSec)}
              </div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-zinc-800 p-3 print-card">
              <div className="text-[11px] text-zinc-500 print-text-muted">Deep Work max</div>
              <div className="text-lg font-semibold tabular-nums text-emerald-400 print-text-dark mt-0.5">
                {formatDurationFr(summary.longestDeepWorkSec)}
              </div>
            </div>
          </div>
        )}

        {/* Comparison vs previous day */}
        {opts.includeComparison && previousSummary && (
          <div className="rounded-lg bg-[#08080a] border border-zinc-800 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs print-card">
            <span className="font-medium text-zinc-400 print-text-muted">
              Comparaison vs veille ({previousSummary.date})
            </span>
            <div className="flex flex-wrap gap-4 font-mono tabular-nums">
              <span className="text-zinc-200 print-text-dark">
                Prépa : {formatDeltaSec(summary.productiveSec - previousSummary.productiveSec)}
              </span>
              <span className="text-zinc-200 print-text-dark">
                Distractions :{' '}
                {formatDeltaSec(summary.distractionSec - previousSummary.distractionSec)}
              </span>
              {summary.focusScore !== null && previousSummary.focusScore !== null && (
                <span className="text-zinc-200 print-text-dark">
                  Focus : {summary.focusScore - previousSummary.focusScore >= 0 ? '+' : ''}
                  {summary.focusScore - previousSummary.focusScore} pts
                </span>
              )}
            </div>
          </div>
        )}

        {/* Embedded Charts (included in PDF print!) */}
        {opts.includeCharts && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <HourlyChart
              hourlyProductiveMin={summary.hourlyProductiveMin}
              hourlyDistractionMin={summary.hourlyDistractionMin}
            />
            <div className="rounded-xl glass-card p-4 print-card space-y-3">
              <h3 className="text-sm font-medium text-zinc-100 print-text-dark">
                Répartition par catégorie
              </h3>
              <div className="space-y-2">
                {summary.byCategory.map((c) => (
                  <div key={c.categoryId} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-300 print-text-dark">{c.categoryName}</span>
                      <span className="font-mono tabular-nums text-zinc-400 print-text-muted">
                        {formatDurationFr(c.deduplicatedSec)} ({c.percentage}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(2, c.percentage)}%`, backgroundColor: c.color }}
                        className="h-full"
                      />
                    </div>
                  </div>
                ))}
                {summary.byCategory.length === 0 && (
                  <p className="text-xs text-zinc-500">Aucune donnée.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Goals & Schedule Rules */}
        {opts.includeGoalsAndSchedule && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Objectifs du jour
              </h3>
              <div className="space-y-1.5">
                {summary.goalProgress.map((gp) => (
                  <div
                    key={gp.goal.id}
                    className="flex items-center justify-between text-xs bg-[#050507] border border-zinc-800 rounded-lg px-3 py-2 print-card"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-zinc-200 print-text-dark">
                      {gp.achieved ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      )}
                      {gp.goal.label}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400 print-text-dark">
                      {formatDurationFr(gp.actualMinutes * 60)} /{' '}
                      {gp.goal.mode === 'min' ? '≥' : '≤'}{' '}
                      {formatDurationFr(gp.goal.targetMinutes * 60)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                Horaires (trop tôt / trop tard)
              </h3>
              <div className="space-y-1.5">
                {summary.scheduleViolations.map((sv) => (
                  <div
                    key={sv.rule.id}
                    className="flex items-center justify-between text-xs bg-[#050507] border border-zinc-800 rounded-lg px-3 py-2 print-card"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-zinc-200 print-text-dark">
                      {sv.violated ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      {sv.rule.label}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400 print-text-dark">
                      {sv.totalMinutes} min
                    </span>
                  </div>
                ))}
                {summary.scheduleViolations.length === 0 && (
                  <p className="text-xs text-zinc-500">Aucune règle horaire configurée.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Top Apps */}
        {opts.includeTopApps && summary.topApps.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Top Applications
            </h3>
            <div className="divide-y divide-zinc-900 border border-zinc-800 rounded-lg overflow-hidden print-card">
              {summary.topApps.slice(0, 10).map((app) => (
                <div
                  key={`${app.appId}-${app.appName}`}
                  className="px-3.5 py-2 flex items-center justify-between text-xs bg-[#050507] print-card"
                >
                  <span className="font-medium text-zinc-200 print-text-dark">
                    {app.appName}{' '}
                    <span className="text-zinc-500 font-normal">({app.devices.join(', ')})</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-300 print-text-dark">
                    {formatDurationFr(app.totalSec)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Chronological log */}
        {opts.includeTimeline && (
          <div className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Journal chronologique
            </h3>
            {summary.timelineBlocks.length === 0 ? (
              <p className="text-xs text-zinc-500">Aucune activité sur cette date.</p>
            ) : (
              <div className="divide-y divide-zinc-900 border border-zinc-800 rounded-lg overflow-hidden print-card">
                {summary.timelineBlocks.map((b, idx) => (
                  <div
                    key={`${b.startedAt}-${idx}`}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs bg-[#050507] print-card"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                        {formatHm(b.startedAt)}–{formatHm(b.endedAt)}
                      </span>
                      <span className="font-medium text-zinc-100 print-text-dark">
                        {b.categoryName}
                      </span>
                      <span className="text-zinc-500 truncate print-text-muted">
                        {b.topApps.join(', ')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-zinc-500 print-text-muted">
                        {b.devices.join(' + ')}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-200 print-text-dark">
                        {formatDurationFr(b.durationSec)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
