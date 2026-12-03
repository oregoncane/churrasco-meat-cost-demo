import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export const card = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900";
export const btn =
  "inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700";
export const btnSm =
  "inline-flex items-center justify-center rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700";
export const btnPrimary =
  "inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";
export const field =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";
export const cellInput = `${field} px-2 py-1 text-right tabular-nums`;

export type Tone = "success" | "warning" | "danger";
export const toneBadge: Record<Tone, string> = {
  success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  danger: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};
export const toneText: Record<Tone, string> = {
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-red-600 dark:text-red-400",
};

/* ---------- formatting ---------- */
export const money0 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
export const money2 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const signedMoney0 = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
export const lb1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const lb0 = (n: number) => Math.round(n).toLocaleString("en-US");
export const signedLb = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const pct1 = (f: number | null) => (f === null ? "n/a" : (f * 100).toFixed(1) + "%");
export const signedPct1 = (f: number | null) => (f === null ? "n/a" : (f > 0 ? "+" : f < 0 ? "-" : "") + Math.abs(f * 100).toFixed(1) + "%");

export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- components ---------- */

/** A number input that lets you type freely ("12.", "") and only reports valid numbers. */
export function NumInput({ value, onChange, step = "any", min = 0, max, className = cellInput, label, width = "w-24" }: { value: number; onChange: (n: number) => void; step?: string; min?: number; max?: number; className?: string; label: string; width?: string }) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      className={`${className.replace(/\bw-full\b/, "")} ${width}`}
      value={text}
      step={step}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        setText(String(value));
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const n = Number(t.replace(/[$,%\s]/g, ""));
        if (t.trim() !== "" && Number.isFinite(n) && n >= min && (max === undefined || n <= max)) onChange(n);
      }}
    />
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-lg border border-zinc-300 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${o.value === value ? "bg-emerald-600 text-white shadow-sm" : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-700"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Metric({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: Tone }) {
  return (
    <div className={card}>
      <div className="text-sm text-zinc-600 dark:text-zinc-400">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone ? toneText[tone] : ""}`}>{value}</div>
      {detail ? <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">{detail}</div> : null}
    </div>
  );
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${toneBadge[tone]}`}>{children}</span>;
}

export function Section({ id, title, intro, children, aside }: { id: string; title: string; intro?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  const h = useId();
  return (
    <section id={id} aria-labelledby={h} className="mb-12 scroll-mt-16 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id={h} className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
          {intro ? <p className="mt-2 max-w-3xl text-sm text-zinc-600 sm:text-base dark:text-zinc-400">{intro}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Table({ head, rows, foot, min = "720px", align }: { head: ReactNode[]; rows: ReactNode[][]; foot?: ReactNode[]; min?: string; align?: ("l" | "r")[] }) {
  const a = (i: number) => ((align?.[i] ?? (i === 0 ? "l" : "r")) === "r" ? "text-right" : "text-left");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            {head.map((h, i) => (
              <th key={i} scope="col" className={`px-2 py-2 font-semibold ${a(i)}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r, ri) => (
            <tr key={ri} className="align-top">
              {r.map((c, i) => (
                <td key={i} className={`px-2 py-2 tabular-nums ${a(i)}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot ? (
          <tfoot>
            <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
              {foot.map((c, i) => (
                <td key={i} className={`px-2 py-2 tabular-nums ${a(i)}`}>{c}</td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

/** Simple SVG charts: bars or a line, with an optional second (reference) line. */
export function Sparkline({ values, width = 72, height = 22, label }: { values: number[]; width?: number; height?: number; label: string }) {
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pad = 2;
  const x = (i: number) => pad + (values.length === 1 ? (width - pad * 2) / 2 : ((width - pad * 2) * i) / (values.length - 1));
  const y = (v: number) => pad + (height - pad * 2) * (1 - (v - lo) / span);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values[values.length - 1];
  const first = values[0];
  const tone = last > first + span * 0.02 ? "stroke-amber-600" : last < first - span * 0.02 ? "stroke-emerald-600" : "stroke-zinc-500";
  const fill = tone.replace("stroke-", "fill-");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="inline-block align-middle">
      <path d={d} fill="none" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" className={tone} />
      <circle cx={x(values.length - 1)} cy={y(last)} r="2" className={fill} />
    </svg>
  );
}

export function Chart({ title, labels, values, refValues, refLabel, format, kind = "bar", min0 = true }: { title: string; labels: string[]; values: (number | null)[]; refValues?: (number | null)[]; refLabel?: string; format: (n: number) => string; kind?: "bar" | "line"; min0?: boolean }) {
  const W = 560;
  const H = 220;
  const pad = { l: 66, r: 12, t: 14, b: 38 };
  const all = [...values, ...(refValues ?? [])].filter((v): v is number => v !== null);
  const hi = Math.max(1e-9, ...all);
  const lo = min0 || !all.length ? 0 : Math.min(...all) * 0.95;
  const span = hi - lo || 1;
  const ymax = hi + span * 0.08;
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * (i + 0.5)) / Math.max(1, labels.length);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (ymax - lo));
  const bw = Math.min(30, ((W - pad.l - pad.r) / Math.max(1, labels.length)) * 0.62);
  const ticks = [0, 0.5, 1].map((f) => lo + (ymax - lo) * f);
  const path = (vs: (number | null)[]) => vs.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).reduce<string[]>((acc, p) => { if (p) acc.push(`${acc.length ? "L" : "M"}${p}`); return acc; }, []).join(" ");
  const alt = `${title}: ` + labels.map((l, i) => `${l} ${values[i] === null ? "no data" : format(values[i]!)}`).join(", ");
  return (
    <figure className={card}>
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold">
        <span>{title}</span>
        {refValues ? <span className="text-xs font-normal text-zinc-500"><span className="inline-block h-0.5 w-4 translate-y-[-3px] bg-amber-500 align-middle" /> {refLabel}</span> : null}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={alt} className="w-full">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-zinc-200 dark:stroke-zinc-800" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-zinc-500 text-[15px]">{format(t)}</text>
          </g>
        ))}
        {kind === "bar"
          ? values.map((v, i) => (v === null ? null : <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, y(lo) - y(v))} rx={3} className="fill-emerald-600"><title>{`${labels[i]}: ${format(v)}`}</title></rect>))
          : null}
        {kind === "line" ? (
          <>
            <path d={path(values)} fill="none" strokeWidth={2.5} strokeLinejoin="round" className="stroke-emerald-600" />
            {values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={3.5} className="fill-emerald-600"><title>{`${labels[i]}: ${format(v)}`}</title></circle>))}
          </>
        ) : null}
        {refValues ? <path d={path(refValues)} fill="none" strokeWidth={2} strokeDasharray="5 4" className="stroke-amber-500" /> : null}
        {labels.map((l, i) => (labels.length > 6 && i % 2 === 1 ? null : <text key={i} x={x(i)} y={H - 12} textAnchor="middle" className="fill-zinc-500 text-[15px]">{l}</text>))}
      </svg>
    </figure>
  );
}
