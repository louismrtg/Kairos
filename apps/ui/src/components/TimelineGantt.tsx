import { useMemo, useState } from 'react';
import { formatDurationFr, type Category, type DeviceInfo, type UsageSession } from '@kairos/shared';
import { Laptop, Smartphone, Tablet } from 'lucide-react';

interface Props {
  dateStr: string;
  devices: DeviceInfo[];
  sessions: UsageSession[];
  categories: Category[];
}

function formatHm(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TimelineGantt({ dateStr, devices, sessions, categories }: Props) {
  const [selected, setSelected] = useState<UsageSession | null>(null);
  const [rangeStartHour, setRangeStartHour] = useState<number>(6);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { dayStartMs, rangeTotalMs, hours } = useMemo(() => {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const start = new Date(y!, mo! - 1, d!, rangeStartHour, 0, 0, 0).getTime();
    const end = new Date(y!, mo! - 1, d!, 24, 0, 0, 0).getTime();
    const hrs: number[] = [];
    for (let h = rangeStartHour; h <= 24; h += 2) {
      hrs.push(h);
    }
    return { dayStartMs: start, rangeTotalMs: end - start, hours: hrs };
  }, [dateStr, rangeStartHour]);

  const tracks = useMemo(() => {
    const map = new Map<string, { device: DeviceInfo; items: UsageSession[] }>();
    for (const dev of devices) {
      map.set(dev.id, { device: dev, items: [] });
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
        });
      }
      map.get(s.deviceId)!.items.push(s);
    }
    return [...map.values()];
  }, [devices, sessions]);

  const renderIcon = (device: DeviceInfo) => {
    const lower = device.name.toLowerCase();
    if (device.platform === 'windows') return <Laptop className="w-4 h-4 text-indigo-400" />;
    if (lower.includes('tab') || lower.includes('ipad'))
      return <Tablet className="w-4 h-4 text-sky-400" />;
    return <Smartphone className="w-4 h-4 text-emerald-400" />;
  };

  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 print-card">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-white print-text-dark">
            Frise chronologique unifiée (multi-appareils)
          </h2>
          <p className="text-xs text-slate-400 print-text-muted">
            Clique sur un bloc pour voir l’application et le titre de fenêtre exact.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs no-print">
          <button
            type="button"
            onClick={() => setRangeStartHour(0)}
            className={`px-2.5 py-1 rounded-lg border transition ${
              rangeStartHour === 0
                ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                : 'border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            00h–24h
          </button>
          <button
            type="button"
            onClick={() => setRangeStartHour(6)}
            className={`px-2.5 py-1 rounded-lg border transition ${
              rangeStartHour === 6
                ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                : 'border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            06h–24h
          </button>
        </div>
      </div>

      {/* Hour Ruler */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-[150px_1fr] items-center mb-2">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              Appareil
            </div>
            <div className="relative h-5">
              {hours.map((h) => {
                const pct = ((h - rangeStartHour) / (24 - rangeStartHour)) * 100;
                return (
                  <span
                    key={h}
                    style={{ left: `${pct}%` }}
                    className="absolute -translate-x-1/2 text-[10px] font-mono text-slate-500"
                  >
                    {String(h).padStart(2, '0')}h
                  </span>
                );
              })}
            </div>
          </div>

          {/* Device Tracks */}
          <div className="space-y-2.5">
            {tracks.map(({ device, items }) => (
              <div key={device.id} className="grid grid-cols-[150px_1fr] items-center gap-2">
                <div className="flex items-center gap-2 pr-2 truncate">
                  {renderIcon(device)}
                  <span className="text-xs font-medium text-slate-200 truncate print-text-dark">
                    {device.name}
                  </span>
                </div>

                <div className="relative h-10 rounded-xl bg-slate-950/90 border border-slate-800/80 overflow-hidden">
                  {/* Vertical hour grid lines */}
                  {hours.map((h) => {
                    const pct = ((h - rangeStartHour) / (24 - rangeStartHour)) * 100;
                    return (
                      <div
                        key={h}
                        style={{ left: `${pct}%` }}
                        className="absolute top-0 bottom-0 w-px bg-slate-800/50"
                      />
                    );
                  })}

                  {items.map((s) => {
                    const startMs = Math.max(dayStartMs, Date.parse(s.startedAt));
                    const endMs = Math.min(dayStartMs + rangeTotalMs, Date.parse(s.endedAt));
                    if (endMs <= startMs) return null;

                    const leftPct = ((startMs - dayStartMs) / rangeTotalMs) * 100;
                    const widthPct = Math.max(0.45, ((endMs - startMs) / rangeTotalMs) * 100);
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
                        className={`absolute top-1.5 bottom-1.5 rounded-md transition-all hover:brightness-110 focus:outline-none ${
                          isSelected ? 'ring-2 ring-white z-10' : 'opacity-90'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Category legend */}
      <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t border-slate-800/80">
        {categories.map((c) => (
          <div key={c.id} className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: c.color }} />
            <span>{c.name}</span>
          </div>
        ))}
      </div>

      {/* Selected session inspector */}
      {selected && (
        <div className="mt-4 rounded-xl bg-slate-950 border border-indigo-500/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-xs text-indigo-300 font-medium">
              <span>
                {formatHm(selected.startedAt)} → {formatHm(selected.endedAt)} (
                {formatDurationFr(selected.durationSec)})
              </span>
              <span>•</span>
              <span>{selected.deviceName ?? selected.deviceId}</span>
            </div>
            <div className="text-sm font-semibold text-white truncate">{selected.appName}</div>
            {selected.windowTitle && (
              <div className="text-xs text-slate-400 truncate">{selected.windowTitle}</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span
              className="px-2.5 py-1 rounded-full text-xs font-medium text-white"
              style={{ backgroundColor: catMap.get(selected.categoryId)?.color ?? '#64748B' }}
            >
              {catMap.get(selected.categoryId)?.name ?? 'Autre'}
            </span>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-slate-400 hover:text-white px-2 py-1"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
