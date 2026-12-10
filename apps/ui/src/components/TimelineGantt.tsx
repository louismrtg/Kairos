import { useMemo, useState } from 'react';
import { formatDurationFr, type Category, type DeviceInfo, type UsageSession } from '@kairos/shared';
import { Clock, Laptop, Smartphone, Tablet, Tag, X } from 'lucide-react';

interface Props {
  dateStr: string;
  devices: DeviceInfo[];
  sessions: UsageSession[];
  categories: Category[];
  onQuickRecategorize?: (session: UsageSession, categoryId: string) => void;
}

type RangePreset = {
  id: string;
  label: string;
  startHour: number;
  endHour: number;
  step: number;
};

const RANGE_PRESETS: RangePreset[] = [
  { id: 'day', label: '06h–24h', startHour: 6, endHour: 24, step: 2 },
  { id: 'full', label: '00h–24h', startHour: 0, endHour: 24, step: 3 },
  { id: 'morning', label: 'Matin', startHour: 6, endHour: 13, step: 1 },
  { id: 'afternoon', label: 'Aprèm', startHour: 12, endHour: 19, step: 1 },
  { id: 'evening', label: 'Soir', startHour: 18, endHour: 24, step: 1 },
];

function formatHm(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todayYmdLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export function TimelineGantt({
  dateStr,
  devices,
  sessions,
  categories,
  onQuickRecategorize,
}: Props) {
  const [selected, setSelected] = useState<UsageSession | null>(null);
  const [presetId, setPresetId] = useState<string>('day');

  const preset = RANGE_PRESETS.find((p) => p.id === presetId) ?? RANGE_PRESETS[0]!;
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { rangeStartMs, rangeEndMs, rangeTotalMs, hours, nowPercent } = useMemo(() => {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const start = new Date(y!, mo! - 1, d!, preset.startHour, 0, 0, 0).getTime();
    const end = new Date(y!, mo! - 1, d!, preset.endHour, 0, 0, 0).getTime();
    const total = end - start;
    const hrs: number[] = [];
    for (let h = preset.startHour; h <= preset.endHour; h += preset.step) {
      hrs.push(h);
    }

    let nowPct: number | null = null;
    if (dateStr === todayYmdLocal()) {
      const nowMs = Date.now();
      if (nowMs >= start && nowMs <= end) {
        nowPct = ((nowMs - start) / total) * 100;
      }
    }

    return {
      rangeStartMs: start,
      rangeEndMs: end,
      rangeTotalMs: total,
      hours: hrs,
      nowPercent: nowPct,
    };
  }, [dateStr, preset]);

  const tracks = useMemo(() => {
    const map = new Map<string, { device: DeviceInfo; items: UsageSession[]; totalSec: number }>();
    for (const dev of devices) {
      if (dev.revokedAt) continue;
      map.set(dev.id, { device: dev, items: [], totalSec: 0 });
    }
    for (const s of sessions) {
      if (s.isAfk) continue;
      if (!map.has(s.deviceId)) {
        map.set(s.deviceId, {
          device: {
            id: s.deviceId,
            name: s.deviceName ?? s.deviceId,
            platform: s.platform ?? 'windows',
            appVersion: null,
            lastSyncAt: null,
            createdAt: '',
            revokedAt: null,
          },
          items: [],
          totalSec: 0,
        });
      }
      const entry = map.get(s.deviceId)!;
      entry.items.push(s);
      entry.totalSec += s.durationSec;
    }
    return [...map.values()];
  }, [devices, sessions]);

  const renderIcon = (device: DeviceInfo) => {
    const lower = device.name.toLowerCase();
    if (device.platform === 'windows') return <Laptop className="w-4 h-4 text-indigo-400 shrink-0" />;
    if (lower.includes('tab') || lower.includes('ipad'))
      return <Tablet className="w-4 h-4 text-sky-400 shrink-0" />;
    return <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />;
  };

  return (
    <div className="rounded-3xl glass-card p-4 sm:p-6 print-card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-semibold text-white tracking-tight print-text-dark">
            Frise chronologique unifiée
          </h2>
          <p className="text-xs text-slate-400 print-text-muted mt-0.5">
            Touche ou clique sur n’importe quel créneau pour inspecter l’app ou changer sa catégorie.
          </p>
        </div>

        {/* Zoom presets */}
        <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/[0.06] overflow-x-auto no-scrollbar no-print">
          {RANGE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition ${
                presetId === p.id
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal scrollable Gantt tracks */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div className="min-w-[560px]">
          {/* Time Ruler */}
          <div className="grid grid-cols-[135px_1fr] sm:grid-cols-[175px_1fr] items-center mb-2.5 gap-3">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
              Appareil
            </div>
            <div className="relative h-5">
              {hours.map((h) => {
                const pct = ((h - preset.startHour) / (preset.endHour - preset.startHour)) * 100;
                return (
                  <span
                    key={h}
                    style={{ left: `${pct}%` }}
                    className="absolute -translate-x-1/2 text-[10px] font-mono tabular-nums text-slate-500"
                  >
                    {String(h).padStart(2, '0')}h
                  </span>
                );
              })}
            </div>
          </div>

          {/* Tracks */}
          <div className="space-y-3">
            {tracks.map(({ device, items, totalSec }) => (
              <div
                key={device.id}
                className="grid grid-cols-[135px_1fr] sm:grid-cols-[175px_1fr] items-center gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-8 w-8 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0">
                    {renderIcon(device)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate print-text-dark">
                      {device.name}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-400">
                      {formatDurationFr(totalSec)}
                    </div>
                  </div>
                </div>

                <div className="relative h-11 rounded-2xl bg-black/45 border border-white/[0.06] overflow-hidden">
                  {/* Grid lines */}
                  {hours.map((h) => {
                    const pct = ((h - preset.startHour) / (preset.endHour - preset.startHour)) * 100;
                    return (
                      <div
                        key={h}
                        style={{ left: `${pct}%` }}
                        className="absolute top-0 bottom-0 w-px bg-white/[0.04]"
                      />
                    );
                  })}

                  {/* Live "Now" marker */}
                  {nowPercent !== null && (
                    <div
                      style={{ left: `${nowPercent}%` }}
                      className="absolute top-0 bottom-0 w-0.5 bg-indigo-400/90 z-20 pointer-events-none shadow-[0_0_8px_rgba(129,140,248,0.8)]"
                    />
                  )}

                  {items.map((s) => {
                    const startMs = Math.max(rangeStartMs, Date.parse(s.startedAt));
                    const endMs = Math.min(rangeEndMs, Date.parse(s.endedAt));
                    if (endMs <= startMs) return null;

                    const leftPct = ((startMs - rangeStartMs) / rangeTotalMs) * 100;
                    const widthPct = Math.max(0.55, ((endMs - startMs) / rangeTotalMs) * 100);
                    const cat = catMap.get(s.categoryId);
                    const isSelected = selected?.id === s.id;

                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelected(s)}
                        title={`${formatHm(s.startedAt)}–${formatHm(s.endedAt)} • ${s.appName}${s.windowTitle ? ` — ${s.windowTitle}` : ''}`}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: cat?.color ?? '#64748B',
                        }}
                        className={`absolute top-1.5 bottom-1.5 rounded-lg transition-all hover:brightness-115 focus:outline-none ${
                          isSelected ? 'ring-2 ring-white z-10 scale-y-105' : 'opacity-90'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}

            {tracks.length === 0 && (
              <div className="rounded-2xl bg-black/30 border border-dashed border-white/10 py-8 text-center text-xs text-slate-400">
                Aucune session enregistrée pour cette date.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Category legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 pt-3.5 border-t border-white/[0.06]">
        {categories.map((c) => (
          <div key={c.id} className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
            <span>{c.name}</span>
          </div>
        ))}
      </div>

      {/* Selected Session Inspector + 1-Click Reclassify */}
      {selected && (
        <div className="mt-4 rounded-2xl bg-indigo-950/35 border border-indigo-400/30 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-300 font-medium tabular-nums">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {formatHm(selected.startedAt)} → {formatHm(selected.endedAt)} (
                  {formatDurationFr(selected.durationSec)})
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-300">{selected.deviceName ?? selected.deviceId}</span>
              </div>
              <div className="text-sm font-bold text-white truncate">{selected.appName}</div>
              {selected.windowTitle && (
                <div className="text-xs text-slate-400 break-words">{selected.windowTitle}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {onQuickRecategorize && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.08]">
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 mr-1">
                <Tag className="w-3 h-3" />
                Reclasser :
              </span>
              {categories.map((c) => {
                const active = selected.categoryId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onQuickRecategorize(selected, c.id);
                      setSelected({ ...selected, categoryId: c.id });
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                      active
                        ? 'text-white border-white/50 shadow'
                        : 'text-slate-300 border-white/10 bg-black/30 hover:border-white/30'
                    }`}
                    style={active ? { backgroundColor: c.color } : undefined}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
