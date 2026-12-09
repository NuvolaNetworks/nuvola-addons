"use client";

import type { DomainReadiness } from "@/lib/promo/store";

interface ReadinessRadarProps {
  domains: DomainReadiness[];
  competitiveScore: number;
}

export function ReadinessRadar({ domains, competitiveScore }: ReadinessRadarProps) {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const maxRadius = 96;
  const rings = [25, 50, 75, 100];
  const count = domains.length || 5;

  function pointFor(index: number, valuePercent: number): { x: number; y: number } {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, valuePercent)) / 100) * maxRadius;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  }

  function polygonPoints(values: number[]): string {
    return values
      .map((val, idx) => {
        const p = pointFor(idx, val);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(" ");
  }

  const scorePoints = polygonPoints(domains.map((d) => d.score));
  const targetPoints = polygonPoints(domains.map(() => competitiveScore));

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-64 w-64 max-w-full overflow-visible sm:h-72 sm:w-72"
        role="img"
        aria-label="5-Domain Promotional Exam Readiness Radar"
      >
        {/* Concentric grid polygons */}
        {rings.map((ring) => (
          <polygon
            key={ring}
            points={polygonPoints(domains.map(() => ring))}
            fill="none"
            stroke="#1e293b"
            strokeWidth="1"
          />
        ))}

        {/* Axis spokes */}
        {domains.map((d, idx) => {
          const outer = pointFor(idx, 100);
          return (
            <line
              key={d.domain}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="#1e293b"
              strokeWidth="1"
            />
          );
        })}

        {/* Competitive cut-score benchmark polygon */}
        <polygon
          points={targetPoints}
          fill="rgba(245, 158, 11, 0.06)"
          stroke="#f59e0b"
          strokeDasharray="4 3"
          strokeWidth="1.5"
        />

        {/* Officer mastery polygon */}
        <polygon
          points={scorePoints}
          fill="rgba(99, 102, 241, 0.28)"
          stroke="#818cf8"
          strokeWidth="2.5"
        />

        {/* Data points */}
        {domains.map((d, idx) => {
          const pt = pointFor(idx, d.score);
          const color =
            d.score >= competitiveScore
              ? "#34d399"
              : d.score >= 70
                ? "#818cf8"
                : "#fb7185";
          return (
            <circle
              key={d.domain}
              cx={pt.x}
              cy={pt.y}
              r="4.5"
              fill={color}
              stroke="#020617"
              strokeWidth="1.5"
            />
          );
        })}

        {/* Axis Labels */}
        {domains.map((d, idx) => {
          const labelPt = pointFor(idx, 124);
          const anchor =
            Math.abs(labelPt.x - cx) < 10
              ? "middle"
              : labelPt.x > cx
                ? "start"
                : "end";
          return (
            <g key={`${d.domain}-label`}>
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor={anchor}
                className="fill-slate-300 text-[10px] font-semibold"
              >
                {d.shortLabel}
              </text>
              <text
                x={labelPt.x}
                y={labelPt.y + 12}
                textAnchor={anchor}
                className="fill-indigo-300 text-[10px] font-mono font-bold"
              >
                {d.score}%
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
          Officer Mastery
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-amber-400" />
          Competitive Target ({competitiveScore}%)
        </span>
      </div>
    </div>
  );
}
