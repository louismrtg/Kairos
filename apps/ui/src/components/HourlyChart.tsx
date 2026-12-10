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
    <div className="rounded-3xl glass-card p-5 print-card flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div>
          <h3 className="text-sm font-semibold text-white print-text-dark">
            Rythme horaire
          </h3>
          <p className="text-xs text-slate-400 print-text-muted mt-0.5">
            Concentration Prépa vs Distractions par tranche d’heure.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
            Prépa
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Distraction
          </span>
        </div>
      </div>

      <div className="h-40 flex items-end gap-1 sm:gap-1.5 pt-2">
        {hourlyProductiveMin.map((prod, hour) => {
          const dist = hourlyDistractionMin[hour] ?? 0;
          const prodH = Math.round((prod / maxMin) * 100);
          const distH = Math.round((dist / maxMin) * 100);
          return (
            <div
              key={hour}
              className="flex-1 h-full flex flex-col items-center justify-end group"
              title={`${String(hour).padStart(2, '0')}h : ${prod} min Prépa, ${dist} min Distraction`}
            >
              <div className="w-full flex-1 flex flex-col justify-end gap-0.5 rounded-t-md bg-white/[0.02]">
                {dist > 0 && (
                  <div
                    style={{ height: `${Math.max(5, distH)}%` }}
                    className="w-full rounded-t-md bg-gradient-to-t from-rose-600 to-rose-400 group-hover:brightness-115 transition"
                  />
                )}
                {prod > 0 && (
                  <div
                    style={{ height: `${Math.max(5, prodH)}%` }}
                    className="w-full rounded-t-md bg-gradient-to-t from-indigo-600 to-sky-400 group-hover:brightness-115 transition"
                  />
                )}
              </div>
              <span className="mt-2 text-[9px] font-mono tabular-nums text-slate-500">
                {hour % 3 === 0 ? `${hour}h` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
