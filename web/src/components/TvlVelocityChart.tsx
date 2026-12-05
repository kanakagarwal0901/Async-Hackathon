"use client";

import React, { useMemo, useState } from "react";
import type { TvlPoint } from "@/types/sentinel";

interface TvlVelocityChartProps {
  points: TvlPoint[];
  thresholdUsd: number;
  poolBCritical: boolean;
}

export function TvlVelocityChart({
  points,
  thresholdUsd,
  poolBCritical,
}: TvlVelocityChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const height = 236;
  const padL = 56;
  const padR = 20;
  const padT = 26;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yTicks = [0, 5000, 10000, 15000, 20000, 25000];
  const maxY = 25000;

  const coords = useMemo(() => {
    const count = Math.max(1, points.length - 1);
    return points.map((pt, i) => {
      const x = padL + (i / count) * plotW;
      const yA = padT + plotH - (Math.min(maxY, pt.poolA) / maxY) * plotH;
      const yB = padT + plotH - (Math.min(maxY, pt.poolB) / maxY) * plotH;
      return { ...pt, x, yA, yB };
    });
  }, [points, plotH, plotW]);

  const pathA = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.yA.toFixed(1)}`).join(" ");
  const pathB = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.yB.toFixed(1)}`).join(" ");
  const tripwireY = padT + plotH - (thresholdUsd / maxY) * plotH;

  const activePoint = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
  const lastPoint = coords[coords.length - 1];

  return (
    <div className="relative">
      {/* Header Legend (swatches match line marks) */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#5c5c62]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-[#0071e3]" />
            <span>Pool B (High Yield)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-[#1d1d1f]" />
            <span>Pool A (Safe Reserve)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 border-t border-dashed border-[#c41e3a]" />
            <span>50% Tripwire (${(thresholdUsd / 1000).toFixed(0)}k)</span>
          </span>
        </div>
        <span className="text-[12px] text-[#6e6e73] tabular-nums">10-minute rolling window</span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="10-minute pool liquidity velocity chart comparing Pool A and Pool B against the 50 percent tripwire threshold"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal gridlines + round Y ticks */}
          {yTicks.map((tick) => {
            const y = padT + plotH - (tick / maxY) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={width - padR}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? "#d2d2d7" : "#ebebf0"}
                  strokeWidth={tick === 0 ? 1.5 : 1}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#6e6e73"
                  className="tabular-nums"
                >
                  ${tick === 0 ? "0" : `${tick / 1000}k`}
                </text>
              </g>
            );
          })}

          {/* 50% Tripwire Reference Line */}
          <line
            x1={padL}
            x2={width - padR}
            y1={tripwireY}
            y2={tripwireY}
            stroke="#c41e3a"
            strokeWidth={1.25}
            strokeDasharray="4 4"
          />

          {/* Pool A Line */}
          <path
            d={pathA}
            fill="none"
            stroke="#1d1d1f"
            strokeWidth={2}
            strokeLinejoin="miter"
          />

          {/* Pool B Line */}
          <path
            d={pathB}
            fill="none"
            stroke={poolBCritical ? "#c41e3a" : "#0071e3"}
            strokeWidth={2.25}
            strokeLinejoin="miter"
          />

          {/* Event Annotation when Pool B triggers the 50%-in-10m circuit breaker */}
          {poolBCritical && lastPoint && (
            <g>
              <line
                x1={lastPoint.x}
                x2={lastPoint.x}
                y1={padT}
                y2={lastPoint.yB}
                stroke="#c41e3a"
                strokeWidth={1}
              />
              <circle cx={lastPoint.x} cy={lastPoint.yB} r={4} fill="#c41e3a" />
              <text
                x={lastPoint.x - 8}
                y={padT + 10}
                textAnchor="end"
                fontSize="11"
                fontWeight="600"
                fill="#c41e3a"
              >
                Pool B −60% · Auto-withdrawn
              </text>
            </g>
          )}

          {/* Hover vertical guide & point dots */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={padT}
                y2={padT + plotH}
                stroke="#d2d2d7"
                strokeWidth={1}
              />
              <circle cx={activePoint.x} cy={activePoint.yA} r={4} fill="#1d1d1f" />
              <circle
                cx={activePoint.x}
                cy={activePoint.yB}
                r={4}
                fill={poolBCritical ? "#c41e3a" : "#0071e3"}
              />
            </g>
          )}

          {/* Flat X axis labels */}
          {coords.map((c, idx) => (
            <text
              key={c.minuteOffset}
              x={c.x}
              y={height - 8}
              textAnchor={idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle"}
              fontSize="11"
              fill="#6e6e73"
              className="tabular-nums"
            >
              {c.minuteOffset}
            </text>
          ))}

          {/* Invisible hover hit targets */}
          {coords.map((c, idx) => {
            const bandW = plotW / coords.length;
            return (
              <rect
                key={c.minuteOffset}
                x={c.x - bandW / 2}
                y={padT}
                width={bandW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>

        {activePoint && (
          <div className="mt-2 px-3 py-1.5 rounded-lg bg-[#f5f5f7] border border-[#e5e5ea] flex flex-wrap items-center justify-between gap-3 text-[12px] tabular-nums">
            <span className="font-medium text-[#1d1d1f]">{activePoint.minuteOffset}</span>
            <div className="flex items-center gap-4">
              <span className="text-[#1d1d1f]">
                Pool A: <strong>${activePoint.poolA.toLocaleString()}</strong>
              </span>
              <span className={poolBCritical ? "text-[#c41e3a]" : "text-[#0071e3]"}>
                Pool B: <strong>${activePoint.poolB.toLocaleString()}</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
