import { useEffect, useState } from 'react';
import { Pause, Play, Square } from 'lucide-react';

interface ActiveFocusState {
  label: string;
  targetMinutes: number; // 0 = chrono libre
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPauseMs: number;
}

interface Props {
  onFinishSession: (params: { label: string; startedAt: string; endedAt: string }) => Promise<void>;
}

const STORAGE_KEY = 'kairos_active_focus_v1';

function loadFocusState(): ActiveFocusState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ActiveFocusState) : null;
  } catch {
    return null;
  }
}

function formatHms(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function FocusSessionCard({ onFinishSession }: Props) {
  const [active, setActive] = useState<ActiveFocusState | null>(() => loadFocusState());
  const [label, setLabel] = useState('Maths');
  const [targetMinutes, setTargetMinutes] = useState<number>(50);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!active || active.pausedAtMs !== null) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);

  const persist = (next: ActiveFocusState | null) => {
    setActive(next);
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  };

  const handleStart = () => {
    const now = Date.now();
    setNowMs(now);
    persist({
      label: label.trim() || 'Travail Prépa',
      targetMinutes,
      startedAtMs: now,
      pausedAtMs: null,
      accumulatedPauseMs: 0,
    });
  };

  const handleTogglePause = () => {
    if (!active) return;
    const now = Date.now();
    if (active.pausedAtMs === null) {
      persist({ ...active, pausedAtMs: now });
    } else {
      persist({
        ...active,
        pausedAtMs: null,
        accumulatedPauseMs: active.accumulatedPauseMs + (now - active.pausedAtMs),
      });
      setNowMs(now);
    }
  };

  const handleStopAndSave = async () => {
    if (!active) return;
    const endMs = active.pausedAtMs ?? Date.now();
    const effectiveEndMs = Math.max(
      active.startedAtMs + 1000,
      endMs - active.accumulatedPauseMs
    );
    setSaving(true);
    try {
      await onFinishSession({
        label: active.label,
        startedAt: new Date(active.startedAtMs).toISOString(),
        endedAt: new Date(effectiveEndMs).toISOString(),
      });
      persist(null);
    } finally {
      setSaving(false);
    }
  };

  if (active) {
    const refNow = active.pausedAtMs ?? nowMs;
    const elapsedSec = Math.max(
      0,
      Math.floor((refNow - active.startedAtMs - active.accumulatedPauseMs) / 1000)
    );
    const targetSec = active.targetMinutes * 60;
    const pct = targetSec > 0 ? Math.min(100, Math.round((elapsedSec / targetSec) * 100)) : 0;

    return (
      <div className="rounded-xl glass-card p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              active.pausedAtMs ? 'bg-amber-400' : 'bg-blue-500 animate-pulse'
            }`}
          />
          <div className="min-w-0">
            <div className="text-xs font-medium text-zinc-100 truncate">
              Session en cours · {active.label}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {active.targetMinutes > 0
                ? `Objectif ${active.targetMinutes} min (${pct}%)`
                : 'Chrono libre (compte en Prépa même hors écran)'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-lg font-mono font-semibold tabular-nums text-white mr-1">
            {formatHms(elapsedSec)}
          </span>
          <button
            type="button"
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 transition"
          >
            {active.pausedAtMs ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {active.pausedAtMs ? 'Reprendre' : 'Pause'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleStopAndSave()}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition"
          >
            <Square className="w-3 h-3 fill-current" />
            {saving ? 'Enregistrement…' : 'Terminer'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl glass-card p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 no-print">
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
        <span className="text-xs font-medium text-zinc-400">Session de travail :</span>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Matière (Maths, Physique, TIPE...)"
          className="rounded-lg bg-[#050507] border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 w-36 sm:w-44 focus:outline-none focus:border-zinc-600"
        />
        <select
          value={targetMinutes}
          onChange={(e) => setTargetMinutes(Number(e.target.value))}
          className="rounded-lg bg-[#050507] border border-zinc-800 px-2 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-zinc-600"
        >
          <option value={25}>25 min</option>
          <option value={50}>50 min</option>
          <option value={90}>1h30</option>
          <option value={120}>2h</option>
          <option value={0}>Libre</option>
        </select>
      </div>

      <button
        type="button"
        onClick={handleStart}
        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition"
      >
        <Play className="w-3.5 h-3.5 fill-current" />
        Démarrer
      </button>
    </div>
  );
}
