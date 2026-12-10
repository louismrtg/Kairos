import {
  formatDurationFr,
  generateCsvExport,
  generateMarkdownReport,
  type DailySummary,
  type UsageSession,
} from '@kairos/shared';
import { CheckCircle2, Download, FileSpreadsheet, FileText, Printer, XCircle } from 'lucide-react';

interface Props {
  summary: DailySummary;
  sessions: UsageSession[];
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatHm(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function ReportsTab({ summary, sessions }: Props) {
  const handleExportMarkdown = () => {
    const md = generateMarkdownReport(summary);
    downloadTextFile(`kairos-rapport-${summary.date}.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleExportCsv = () => {
    const csv = generateCsvExport(sessions);
    downloadTextFile(`kairos-sessions-${summary.date}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Export bar */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-sm font-semibold text-white">Rapport Prépa — {summary.date}</h2>
          <p className="text-xs text-slate-400">
            Exporte ton bilan lisible en PDF imprimable, Markdown (`.md`) ou CSV (Excel).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition"
          >
            <Printer className="w-3.5 h-3.5" />
            Exporter PDF
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-100 transition"
          >
            <FileText className="w-3.5 h-3.5 text-sky-400" />
            Markdown (.md)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-100 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            CSV (Excel)
          </button>
        </div>
      </div>

      {/* Printable Report Sheet */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 space-y-6 print-card">
        <div className="flex items-start justify-between border-b border-slate-800 pb-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-widest text-indigo-400">
              Kairos • Bilan Quotidien Prépa
            </div>
            <h1 className="text-xl font-bold text-white print-text-dark mt-0.5">
              Journée du {summary.date}
            </h1>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-indigo-400">
              {summary.focusScore !== null ? `${summary.focusScore} %` : '—'}
            </div>
            <div className="text-[11px] text-slate-400 print-text-muted">Score de focus</div>
          </div>
        </div>

        {/* Summary metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 print-card">
            <div className="text-[11px] text-slate-400 print-text-muted">Temps réel dédupliqué</div>
            <div className="text-lg font-bold text-white print-text-dark mt-0.5">
              {formatDurationFr(summary.deduplicatedTotalSec)}
            </div>
            <div className="text-[10px] text-slate-500">
              Brut : {formatDurationFr(summary.rawTotalSec)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 print-card">
            <div className="text-[11px] text-slate-400 print-text-muted">Travail / Prépa</div>
            <div className="text-lg font-bold text-indigo-400 mt-0.5">
              {formatDurationFr(summary.productiveSec)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 print-card">
            <div className="text-[11px] text-slate-400 print-text-muted">Distractions</div>
            <div className="text-lg font-bold text-rose-400 mt-0.5">
              {formatDurationFr(summary.distractionSec)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 print-card">
            <div className="text-[11px] text-slate-400 print-text-muted">Plus long Deep Work</div>
            <div className="text-lg font-bold text-emerald-400 mt-0.5">
              {formatDurationFr(summary.longestDeepWorkSec)}
            </div>
            <div className="text-[10px] text-slate-500">
              {summary.contextSwitches} changements d’app
            </div>
          </div>
        </div>

        {/* Per-device & Goals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Répartition par appareil
            </h3>
            <div className="space-y-1.5">
              {Object.entries(summary.perDeviceSec).map(([dev, sec]) => (
                <div
                  key={dev}
                  className="flex items-center justify-between text-xs bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2 print-card"
                >
                  <span className="font-medium text-slate-200 print-text-dark">{dev}</span>
                  <span className="font-mono text-slate-300 print-text-dark">
                    {formatDurationFr(sec)}
                  </span>
                </div>
              ))}
              {Object.keys(summary.perDeviceSec).length === 0 && (
                <p className="text-xs text-slate-500">Aucune session enregistrée ce jour.</p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Objectifs du jour
            </h3>
            <div className="space-y-1.5">
              {summary.goalProgress.map((gp) => (
                <div
                  key={gp.goal.id}
                  className="flex items-center justify-between text-xs bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2 print-card"
                >
                  <span className="flex items-center gap-1.5 font-medium text-slate-200 print-text-dark">
                    {gp.achieved ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    {gp.goal.label}
                  </span>
                  <span className="font-mono text-slate-300 print-text-dark">
                    {formatDurationFr(gp.actualMinutes * 60)} /{' '}
                    {gp.goal.mode === 'min' ? '≥' : '≤'}{' '}
                    {formatDurationFr(gp.goal.targetMinutes * 60)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Chronological readable log */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Journal chronologique heure par heure
          </h3>
          {summary.timelineBlocks.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune activité sur cette date.</p>
          ) : (
            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden print-card">
              {summary.timelineBlocks.map((b, idx) => (
                <div
                  key={`${b.startedAt}-${idx}`}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-950/40 print-card"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono font-semibold text-indigo-300 shrink-0">
                      {formatHm(b.startedAt)}–{formatHm(b.endedAt)}
                    </span>
                    <span className="font-semibold text-slate-100 print-text-dark">
                      {b.categoryName}
                    </span>
                    <span className="text-slate-400 truncate print-text-muted">
                      {b.topApps.join(', ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400 print-text-muted">
                      {b.devices.join(' + ')}
                    </span>
                    <span className="font-mono font-medium text-slate-200 print-text-dark">
                      {formatDurationFr(b.durationSec)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end text-[11px] text-slate-500 no-print">
          <Download className="w-3.5 h-3.5 mr-1" />
          Astuce : tu peux copier le Markdown dans Notion ou Obsidian pour ton bilan de fin de
          semaine.
        </div>
      </div>
    </div>
  );
}
