interface Props {
  hourlyProductiveMin: number[];
  hourlyDistractionMin: number[];
}

export function HourlyChart({ hourlyProductiveMin, hourlyDistractionMin }: Props) {
  const maxMin = Math.max(
    60,
    ...hourlyProductiveMin.map((p, i) => p + (hourlyDistractionMin[i] ?? 0))
  );

  return (
    <div className="rounded-xl glass-card p-4 sm:p-5 print-card flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-medium text-zinc-100 print-text-dark">Activité par heure</h3>
        <div className="flex items-center gap-3 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-blue-500" />
            Prépa
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-xs bg-red-500" />
            Distraction
          </span>
        </div>
      </div>

      <div className="relative h-36 flex items-end gap-1 pt-2">
        {/* Subtle 30m & 60m horizontal gridlines */}
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-zinc-800/70 pointer-events-none" />
        <div className="absolute inset-x-0 top-2 border-t border-dashed border-zinc-900 pointer-events-none" />

        {hourlyProductiveMin.map((prod, hour) => {
          const dist = hourlyDistractionMin[hour] ?? 0;
          const prodH = Math.round((prod / maxMin) * 100);
          const distH = Math.round((dist / maxMin) * 100);
          return (
            <div
              key={hour}
              className="flex-1 h-full flex flex-col items-center justify-end group z-10"
              title={`${String(hour).padStart(2, '0')}h · ${prod} min Prépa, ${dist} min Distraction`}
            >
              <div className="w-full flex-1 flex flex-col justify-end gap-px">
                {dist > 0 && (
                  <div
                    style={{ height: `${Math.max(4, distH)}%` }}
                    className="w-full rounded-t-[3px] bg-red-500/90 group-hover:bg-red-400 transition-colors"
                  />
                )}
                {prod > 0 && (
                  <div
                    style={{ height: `${Math.max(4, prodH)}%` }}
                    className="w-full rounded-t-[3px] bg-blue-500/90 group-hover:bg-blue-400 transition-colors"
                  />
                )}
              </div>
              <span className="mt-2 text-[9px] font-mono tabular-nums text-zinc-600">
                {hour % 3 === 0 ? `${hour}h` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
