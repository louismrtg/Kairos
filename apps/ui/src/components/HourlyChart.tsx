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
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 sm:p-5 print-card">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-white print-text-dark">
            Rythme horaire (Prépa vs Distractions)
          </h3>
          <p className="text-xs text-slate-400 print-text-muted">
            Repère tes meilleurs créneaux de concentration et tes heures de décrochage.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
            Prépa
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
            Distraction
          </span>
        </div>
      </div>

      <div className="h-36 flex items-end gap-1 sm:gap-1.5">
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
              <div className="w-full flex-1 flex flex-col justify-end gap-0.5">
                {dist > 0 && (
                  <div
                    style={{ height: `${Math.max(4, distH)}%` }}
                    className="w-full rounded-t bg-rose-500/85 group-hover:bg-rose-400 transition"
                  />
                )}
                {prod > 0 && (
                  <div
                    style={{ height: `${Math.max(4, prodH)}%` }}
                    className="w-full rounded-t bg-indigo-500/90 group-hover:bg-indigo-400 transition"
                  />
                )}
              </div>
              <span className="mt-1.5 text-[9px] font-mono text-slate-500">
                {hour % 3 === 0 ? `${hour}h` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
