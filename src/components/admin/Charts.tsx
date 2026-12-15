/** Single-series charts for the dashboard: one hue, thin marks, recessive grid, per-bar hover + table view. */

export function DailyBars({ data, format }: { data: { date: string; total: number; orders: number }[]; format: (v: number) => string }) {
  const W = 640, H = 200, padL = 8, padB = 22, padT = 12;
  const max = Math.max(1, ...data.map((d) => d.total));
  const step = (W - padL * 2) / data.length;
  const bw = Math.min(22, step * 0.55);
  const y = (v: number) => H - padB - (v / max) * (H - padB - padT);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Sales per day, last 14 days">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="#efeae2" strokeWidth={1} />
        ))}
        <line x1={0} x2={W} y1={H - padB} y2={H - padB} stroke="#d9d1c4" strokeWidth={1} />
        {data.map((d, i) => {
          const x = padL + i * step + (step - bw) / 2;
          const top = y(d.total);
          const h = Math.max(0, H - padB - top);
          const r = Math.min(4, h / 2, bw / 2);
          return (
            <g key={d.date} className="group">
              <title>{`${new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${format(d.total)} · ${d.orders} order${d.orders === 1 ? "" : "s"}`}</title>
              <rect x={padL + i * step} y={padT} width={step} height={H - padB - padT} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${H - padB} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - padB} Z`}
                  className="fill-[#8c6d3f] transition-opacity group-hover:opacity-75"
                />
              )}
              {i % 2 === 0 && (
                <text x={padL + i * step + step / 2} y={H - 6} textAnchor="middle" className="fill-[#7a6a58] text-[10px]">
                  {new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </text>
              )}
            </g>
          );
        })}
        <text x={W - 2} y={y(max) - 3} textAnchor="end" className="fill-[#7a6a58] text-[10px]">{format(max)}</text>
      </svg>
      <details className="mt-2 text-xs text-cocoa">
        <summary className="cursor-pointer">Show as table</summary>
        <table className="adm-table mt-2">
          <thead><tr><th>Date</th><th>Orders</th><th className="text-right">Sales</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.date}><td>{d.date}</td><td>{d.orders}</td><td className="text-right">{format(d.total)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

export function HBars({ rows, format }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}${r.sub ? ` · ${r.sub}` : ""}`}>
          <div className="mb-1 flex justify-between text-sm"><span>{r.label}</span><span>{format(r.value)}</span></div>
          <div className="h-2 bg-[#f3eee6]"><div className="h-2 rounded-r bg-[#8c6d3f]" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          {r.sub && <p className="mt-0.5 text-xs text-cocoa">{r.sub}</p>}
        </li>
      ))}
    </ul>
  );
}
