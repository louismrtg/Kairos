import { useMemo, useState } from 'react';
import { formatDurationFr, type Category, type DeviceInfo, type UsageSession } from '@kairos/shared';
import { Laptop, Smartphone, Tablet, X } from 'lucide-react';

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
  stepDesktop: number;
  stepMobile: number;
};

const RANGE_PRESETS: RangePreset[] = [
  { id: 'day', label: '06h–24h', startHour: 6, endHour: 24, stepDesktop: 2, stepMobile: 3 },
  { id: 'full', label: '00h–24h', startHour: 0, endHour: 24, stepDesktop: 3, stepMobile: 6 },
  { id: 'morning', label: 'Matin', startHour: 6, endHour: 13, stepDesktop: 1, stepMobile: 2 },
  { id: 'afternoon', label: 'Aprèm', startHour: 12, endHour: 19, stepDesktop: 1, stepMobile: 2 },
  { id: 'evening', label: 'Soir', startHour: 18, endHour: 24, stepDesktop: 1, stepMobile: 2 },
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

  const { rangeStartMs, rangeEndMs, rangeTotalMs, hoursDesktop, hoursMobile, nowPercent } =
    useMemo(() => {
      const [y, mo, d] = dateStr.split('-').map(Number);
      const start = new Date(y!, mo! - 1, d!, preset.startHour, 0, 0, 0).getTime();
      const end = new Date(y!, mo! - 1, d!, preset.endHour, 0, 0, 0).getTime();
      const total = end - start;

      const hrsD: number[] = [];
      for (let h = preset.startHour; h <= preset.endHour; h += preset.stepDesktop) {
        hrsD.push(h);
      }
      const hrsM: number[] = [];
      for (let h = preset.startHour; h <= preset.endHour; h += preset.stepMobile) {
        hrsM.push(h);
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
        hoursDesktop: hrsD,
        hoursMobile: hrsM,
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
    if (device.platform === 'windows')
      return <Laptop className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    if (lower.includes('tab') || lower.includes('ipad'))
      return <Tablet className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
    return <Smartphone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  };

  const renderTrackBar = (items: UsageSession[], gridHours: number[]) => (
    <div className="relative h-8 rounded-lg bg-[#050507] border border-zinc-800/80 overflow-hidden w-full">
      {gridHours.map((h) => {
        const pct = ((h - preset.startHour) / (preset.endHour - preset.startHour)) * 100;
        return (
          <div
            key={h}
            style={{ left: `${pct}%` }}
            className="absolute top-0 bottom-0 w-px bg-zinc-900"
          />
        );
      })}

      {nowPercent !== null && (
        <div
          style={{ left: `${nowPercent}%` }}
          className="absolute top-0 bottom-0 w-px bg-zinc-200 z-20 pointer-events-none"
        />
      )}

      {items.map((s) => {
        const startMs = Math.max(rangeStartMs, Date.parse(s.startedAt));
        const endMs = Math.min(rangeEndMs, Date.parse(s.endedAt));
        if (endMs <= startMs) return null;

        const leftPct = ((startMs - rangeStartMs) / rangeTotalMs) * 100;
        const widthPct = Math.max(0.6, ((endMs - startMs) / rangeTotalMs) * 100);
        const cat = catMap.get(s.categoryId);
        const isSelected = selected?.id === s.id;

        return (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelected(s)}
            title={`${formatHm(s.startedAt)}–${formatHm(s.endedAt)} · ${s.appName}${s.windowTitle ? ` — ${s.windowTitle}` : ''}`}
            style={{
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              backgroundColor: cat?.color ?? '#52525b',
            }}
            className={`absolute top-1 bottom-1 rounded-[4px] transition-opacity hover:opacity-100 focus:outline-none ${
              isSelected ? 'ring-1 ring-white opacity-100 z-10' : 'opacity-85'
            }`}
          />
        );
      })}
    </div>
  );

  return (
    <div className="rounded-xl glass-card p-4 sm:p-5 print-card">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-medium text-zinc-100 print-text-dark">Chronologie</h2>
          <span className="text-[11px] text-zinc-500 hidden sm:inline">
            Clique sur un bloc pour voir le détail
          </span>
        </div>

        <div className="flex items-center gap-0.5 bg-[#050507] p-0.5 rounded-lg border border-zinc-800/90 overflow-x-auto no-scrollbar no-print">
          {RANGE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition ${
                presetId === p.id
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* MOBILE FULL-WIDTH STACKED TIMELINE (zero horizontal cutoff — 100% of the day fits on screen!) */}
      <div className="sm:hidden space-y-3">
        <div className="relative h-4 px-0.5">
          {hoursMobile.map((h) => {
            const pct = ((h - preset.startHour) / (preset.endHour - preset.startHour)) * 100;
            const align =
              pct <= 2 ? 'translate-x-0' : pct >= 98 ? '-translate-x-full' : '-translate-x-1/2';
            return (
              <span
                key={h}
                style={{ left: `${pct}%` }}
                className={`absolute ${align} text-[10px] font-mono tabular-nums text-zinc-500`}
              >
                {String(h).padStart(2, '0')}h
              </span>
            );
          })}
        </div>

        {tracks.map(({ device, items, totalSec }) => (
          <div key={device.id} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-zinc-200 truncate print-text-dark">
                {renderIcon(device)}
                {device.name}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                {formatDurationFr(totalSec)}
              </span>
            </div>
            {renderTrackBar(items, hoursMobile)}
          </div>
        ))}

        {tracks.length === 0 && (
          <div className="rounded-lg bg-[#050507] border border-zinc-800/80 py-6 text-center text-xs text-zinc-500">
            Aucune activité enregistrée sur cette journée.
          </div>
        )}
      </div>

      {/* DESKTOP / TABLET SIDE-BY-SIDE TIMELINE */}
      <div className="hidden sm:block">
        <div className="grid grid-cols-[165px_1fr] items-center mb-2 gap-3">
          <div className="text-[10px] font-medium text-zinc-500 uppercase tracking-wider">
            Appareil
          </div>
          <div className="relative h-4">
            {hoursDesktop.map((h) => {
              const pct = ((h - preset.startHour) / (preset.endHour - preset.startHour)) * 100;
              const align =
                pct <= 2 ? 'translate-x-0' : pct >= 98 ? '-translate-x-full' : '-translate-x-1/2';
              return (
                <span
                  key={h}
                  style={{ left: `${pct}%` }}
                  className={`absolute ${align} text-[10px] font-mono tabular-nums text-zinc-600`}
                >
                  {String(h).padStart(2, '0')}h
                </span>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          {tracks.map(({ device, items, totalSec }) => (
            <div key={device.id} className="grid grid-cols-[165px_1fr] items-center gap-3">
              <div className="flex items-center justify-between gap-2 min-w-0 pr-1">
                <div className="flex items-center gap-2 min-w-0">
                  {renderIcon(device)}
                  <span className="text-xs font-medium text-zinc-200 truncate print-text-dark">
                    {device.name}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                  {formatDurationFr(totalSec)}
                </span>
              </div>
              {renderTrackBar(items, hoursDesktop)}
            </div>
          ))}

          {tracks.length === 0 && (
            <div className="rounded-lg bg-[#050507] border border-zinc-800/80 py-7 text-center text-xs text-zinc-500">
              Aucune activité enregistrée sur cette journée.
            </div>
          )}
        </div>
      </div>

      {/* Compact legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3.5 pt-3 border-t border-zinc-800/80">
        {categories.map((c) => (
          <div key={c.id} className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: c.color }} />
            <span>{c.name}</span>
          </div>
        ))}
      </div>

      {/* Flat compact inspector */}
      {selected && (
        <div className="mt-3.5 rounded-lg bg-[#050507] border border-zinc-800 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-[11px] font-mono tabular-nums text-zinc-400">
                {formatHm(selected.startedAt)} – {formatHm(selected.endedAt)} (
                {formatDurationFr(selected.durationSec)}) · {selected.deviceName ?? selected.deviceId}
              </div>
              <div className="text-sm font-semibold text-zinc-100 truncate">{selected.appName}</div>
              {selected.windowTitle && (
                <div className="text-xs text-zinc-500 break-words">{selected.windowTitle}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {onQuickRecategorize && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-900">
              <span className="text-[11px] text-zinc-500 mr-1">Catégorie :</span>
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
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition ${
                      active
                        ? 'text-white border-zinc-400'
                        : 'text-zinc-400 border-zinc-800 bg-zinc-900/60 hover:text-zinc-200 hover:border-zinc-700'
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
