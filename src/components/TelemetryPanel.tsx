import React from 'react';
import {
  DecisionExplanation,
  NetworkWorldState,
  PRIORITY_CONFIG,
  PRIORITY_ORDER,
} from '../engine/types';

interface TelemetryPanelProps {
  autonomousWorld: NetworkWorldState;
  baselineWorld: NetworkWorldState;
  onHighlightFlow: (flowId: string | null) => void;
}

function getDecisionDotStyle(
  category: DecisionExplanation['category'],
  severity: DecisionExplanation['severity']
): string {
  if (category === 'ble_mesh') return 'bg-[#38bdf8]';
  switch (severity) {
    case 'critical':
      return 'bg-[#ef4444]';
    case 'warning':
      return 'bg-[#f59e0b]';
    case 'success':
      return 'bg-[#22d3ee]';
    default:
      return 'border border-[#737373] bg-transparent';
  }
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({
  autonomousWorld,
  baselineWorld,
  onHighlightFlow,
}) => {
  const autoM = autonomousWorld.metrics;
  const baseM = baselineWorld.metrics;
  const survivalDelta = Math.round((autoM.criticalSurvivalPct - baseM.criticalSurvivalPct) * 10) / 10;
  const cascadeDiff = baseM.cascadingFailuresCount - autoM.cascadingFailuresCount;

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Stat cards — pure black & white numbers */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-white/10 bg-[#111111] p-4">
          <div className="text-xs text-[#a3a3a3]">Critical survival</div>
          <div className="mt-2 text-2xl font-medium font-mono tabular-nums text-white leading-none">
            {autoM.sosBeaconCount > 0 ? `${autoM.sosBeaconCount} SOS` : `${autoM.criticalSurvivalPct}%`}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {autoM.sosBeaconCount > 0
              ? `BLE Mesh active · ${baseM.criticalSurvivalPct}% base`
              : survivalDelta > 0
                ? `+${survivalDelta}% vs baseline`
                : `${baseM.criticalSurvivalPct}% baseline`}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-4">
          <div className="text-xs text-[#a3a3a3]">Cascading trips</div>
          <div className="mt-2 text-2xl font-medium font-mono tabular-nums text-white leading-none">
            {autoM.cascadingFailuresCount}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {cascadeDiff > 0
              ? `${cascadeDiff} fewer vs baseline`
              : `${baseM.cascadingFailuresCount} in baseline`}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-4">
          <div className="text-xs text-[#a3a3a3]">P0 latency</div>
          <div className="mt-2 text-xl font-medium font-mono tabular-nums text-white leading-none">
            {autoM.avgP0LatencyMs > 0 ? `${autoM.avgP0LatencyMs} ms` : '—'}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {baseM.avgP0LatencyMs > 0 ? `${baseM.avgP0LatencyMs} ms baseline` : 'Offline baseline'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-4">
          <div className="text-xs text-[#a3a3a3]">Recovery time</div>
          <div className="mt-2 text-xl font-medium font-mono tabular-nums text-white leading-none">
            {autoM.recoveryTimeMs} ms
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {autoM.disconnectedCount} offline vs {baseM.disconnectedCount}
          </div>
        </div>
      </div>

      {/* Priority tier delivery breakdown */}
      <section className="rounded-xl border border-white/10 bg-[#111111] p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-white">Delivery by tier</h2>
          <span className="text-xs text-[#666666]">AutoNet vs baseline</span>
        </div>

        <div className="space-y-3">
          {PRIORITY_ORDER.map((tier) => {
            const meta = PRIORITY_CONFIG[tier];
            const autoVal = autoM.byPriority[tier].survivalPct;
            const baseVal = baseM.byPriority[tier].survivalPct;
            return (
              <div key={tier} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="flex items-center gap-2 text-[#a3a3a3]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    {meta.shortLabel}
                  </span>
                  <span>
                    <span className="text-white font-medium">{autoVal}%</span>
                    <span className="text-[#666666]"> vs {baseVal}%</span>
                  </span>
                </div>
                <div className="h-1 w-full bg-[#262626] rounded-full overflow-hidden">
                  <div
                    className="h-full"
                    style={{ width: `${autoVal}%`, backgroundColor: meta.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Explainable decision audit */}
      <section className="rounded-xl border border-white/10 bg-[#111111] p-4 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-white">Decision audit</h2>
          <span className="text-xs font-mono tabular-nums text-[#666666]">
            {autonomousWorld.explanations.length} events
          </span>
        </div>

        <div className="space-y-2 overflow-y-auto pr-1 flex-1">
          {autonomousWorld.explanations.map((exp) => (
            <div
              key={exp.id}
              onMouseEnter={() =>
                exp.affectedFlowIds[0] && onHighlightFlow(exp.affectedFlowIds[0])
              }
              onMouseLeave={() => onHighlightFlow(null)}
              className="rounded-lg border border-white/[0.08] bg-[#0a0a0a] hover:border-white/20 p-3 transition-colors duration-150"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-white leading-snug">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${getDecisionDotStyle(
                      exp.category,
                      exp.severity
                    )}`}
                  />
                  <span>{exp.title}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#666666] shrink-0">
                  {exp.timestamp}
                </span>
              </div>
              <p className="text-xs text-[#a3a3a3] mt-1.5 leading-relaxed">{exp.summary}</p>
              {exp.details.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
                  {exp.details.map((d, idx) => (
                    <li
                      key={idx}
                      className="text-[11px] font-mono text-[#737373] leading-snug"
                    >
                      {d}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
