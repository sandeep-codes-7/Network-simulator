import React from 'react';
import { Power, Scissors, WifiOff } from 'lucide-react';
import {
  NetworkLink,
  NetworkNode,
  NetworkWorldState,
  PRIORITY_CONFIG,
  PRIORITY_ORDER,
  PriorityTier,
  ServiceFlow,
} from '../engine/types';

interface SabotagePanelProps {
  world: NetworkWorldState;
  flows: ServiceFlow[];
  selectedLink: NetworkLink | null;
  selectedNode: NetworkNode | null;
  highlightedFlowId: string | null;
  onHighlightFlow: (flowId: string | null) => void;
  onToggleLinkCut: (linkId: string) => void;
  onChangeLinkBandwidth: (linkId: string, multiplier: number) => void;
  onChangeLinkCongestion: (linkId: string, congestionMbps: number) => void;
  onToggleNodeOffline: (nodeId: string) => void;
  onChangeFlowPriority: (flowId: string, priority: PriorityTier) => void;
  onChangeFlowDemand: (flowId: string, demandMbps: number) => void;
}

export const SabotagePanel: React.FC<SabotagePanelProps> = ({
  world,
  flows,
  selectedLink,
  selectedNode,
  highlightedFlowId,
  onHighlightFlow,
  onToggleLinkCut,
  onChangeLinkBandwidth,
  onChangeLinkCongestion,
  onToggleNodeOffline,
  onChangeFlowPriority,
  onChangeFlowDemand,
}) => {
  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Failure inspector */}
      <section className="rounded-xl border border-white/10 bg-[#111111] p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-white">Failure inspector</h2>
          <span className="text-xs text-[#666666]">Select map element</span>
        </div>

        {selectedLink ? (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      selectedLink.manuallyCut || selectedLink.cascadedOut
                        ? 'border border-[#737373] bg-transparent'
                        : 'bg-white'
                    }`}
                  />
                  <span className="text-xs font-mono text-[#a3a3a3]">{selectedLink.id}</span>
                  <span className="text-sm font-medium text-white truncate">
                    {selectedLink.label}
                  </span>
                </div>
                <div className="text-xs font-mono tabular-nums text-[#737373] mt-1">
                  {selectedLink.usedMbps} / {selectedLink.effectiveCapacityMbps} Mbps (
                  {Math.round(selectedLink.utilization * 100)}%) · {selectedLink.effectiveLatencyMs}{' '}
                  ms
                </div>
              </div>
              {selectedLink.cascadedOut && (
                <span className="text-[11px] font-mono bg-white text-black px-1.5 py-0.5 rounded font-medium shrink-0">
                  Tripped
                </span>
              )}
            </div>

            <button
              onClick={() => onToggleLinkCut(selectedLink.id)}
              className={`btn-press btn-dark-depth w-full h-9 flex items-center justify-center gap-2 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                selectedLink.manuallyCut || selectedLink.cascadedOut
                  ? 'bg-white hover:bg-[#e5e5e5] text-black border-white'
                  : 'bg-[#1c1c1c] hover:bg-[#262626] text-white border-white/15'
              }`}
            >
              <Scissors size={16} strokeWidth={1.5} />
              <span>
                {selectedLink.manuallyCut || selectedLink.cascadedOut
                  ? 'Restore fiber link'
                  : 'Sever fiber link'}
              </span>
            </button>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#a3a3a3]">Bandwidth capacity</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(selectedLink.bandwidthMultiplier * 100)}% (
                  {Math.round(selectedLink.baseCapacityMbps * selectedLink.bandwidthMultiplier)}{' '}
                  Mbps)
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(selectedLink.bandwidthMultiplier * 100)}
                onChange={(e) =>
                  onChangeLinkBandwidth(selectedLink.id, Number(e.target.value) / 100)
                }
                className="w-full accent-white h-1.5 bg-[#262626] rounded cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#a3a3a3]">External congestion</span>
                <span className="font-mono tabular-nums text-white">
                  +{selectedLink.externalCongestionMbps} Mbps
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={500}
                step={20}
                value={selectedLink.externalCongestionMbps}
                onChange={(e) =>
                  onChangeLinkCongestion(selectedLink.id, Number(e.target.value))
                }
                className="w-full accent-white h-1.5 bg-[#262626] rounded cursor-pointer"
              />
            </div>

            <div className="pt-3 border-t border-white/10">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#a3a3a3]">Overload stress</span>
                <span className="font-mono tabular-nums text-white">
                  {selectedLink.overloadStress}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#262626] rounded-full overflow-hidden">
                <div
                  className="h-full bg-white"
                  style={{ width: `${selectedLink.overloadStress}%` }}
                />
              </div>
            </div>
          </div>
        ) : selectedNode ? (
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    selectedNode.offline
                      ? 'border border-[#737373] bg-transparent'
                      : 'bg-white'
                  }`}
                />
                <span className="text-sm font-medium text-white">{selectedNode.name}</span>
              </div>
              <div className="text-xs text-[#737373] mt-1">
                Role: {selectedNode.role} ·{' '}
                <span className={selectedNode.offline ? 'text-[#a3a3a3]' : 'text-white'}>
                  {selectedNode.offline ? 'Offline' : 'Online'}
                </span>
              </div>
            </div>

            {selectedNode.role !== 'satellite' ? (
              <button
                onClick={() => onToggleNodeOffline(selectedNode.id)}
                className={`btn-press btn-dark-depth w-full h-9 flex items-center justify-center gap-2 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                  selectedNode.offline
                    ? 'bg-white hover:bg-[#e5e5e5] text-black border-white'
                    : 'bg-[#1c1c1c] hover:bg-[#262626] text-white border-white/15'
                }`}
              >
                {selectedNode.offline ? (
                  <Power size={16} strokeWidth={1.5} />
                ) : (
                  <WifiOff size={16} strokeWidth={1.5} />
                )}
                <span>{selectedNode.offline ? 'Restore router power' : 'Take router offline'}</span>
              </button>
            ) : (
              <p className="text-xs text-[#a3a3a3] bg-[#1c1c1c] border border-white/10 rounded-lg p-3 leading-relaxed">
                Dormant during normal operation. Activates automatically for P0 and P1 services
                when terrestrial paths fail.
              </p>
            )}
          </div>
        ) : (
          <div className="text-xs text-[#737373] py-4 text-center bg-[#0a0a0a] rounded-lg border border-white/[0.08]">
            Select any link or router on the map to inject failures
          </div>
        )}
      </section>

      {/* Live service priorities */}
      <section className="rounded-xl border border-white/10 bg-[#111111] p-4 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium text-white">Service priorities</h2>
          <span className="text-xs text-[#666666]">Edit live</span>
        </div>

        <div className="space-y-2 overflow-y-auto pr-1 flex-1">
          {flows.map((flow) => {
            const alloc = world.allocations[flow.id];
            const meta = PRIORITY_CONFIG[flow.priority];
            const isHighlighted = highlightedFlowId === flow.id;
            const pct = alloc ? Math.round(alloc.deliveryRatio * 100) : 0;
            const isCriticalDown =
              alloc?.status === 'disconnected' || alloc?.status === 'sla_breach';

            return (
              <div
                key={flow.id}
                onMouseEnter={() => onHighlightFlow(flow.id)}
                onMouseLeave={() => onHighlightFlow(null)}
                className={`rounded-lg border p-3 transition-colors duration-150 cursor-pointer ${
                  isHighlighted
                    ? 'bg-[#1c1c1c] border-white/25'
                    : 'bg-[#0a0a0a] border-white/[0.08] hover:border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-xs font-mono text-[#737373] shrink-0">{flow.id}</span>
                    <span className="text-xs font-medium text-white truncate">
                      {flow.name}
                    </span>
                  </div>

                  <select
                    value={flow.priority}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onChangeFlowPriority(flow.id, e.target.value as PriorityTier)
                    }
                    className={`text-xs font-mono px-2 py-0.5 rounded bg-[#1c1c1c] border border-white/15 cursor-pointer focus:outline-none focus:border-white ${meta.badgeBg}`}
                  >
                    {PRIORITY_ORDER.map((tier) => (
                      <option key={tier} value={tier} className="bg-[#111111] text-white">
                        {tier}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#737373] mb-2">
                  <span>
                    {alloc?.sosBeaconMode
                      ? 'SOS 64 kbps (BLE)'
                      : `${alloc?.deliveredMbps ?? 0}/${flow.demandMbps} Mbps (${pct}%)`}
                  </span>
                  <span
                    className={
                      alloc?.sosBeaconMode
                        ? 'text-[#38bdf8] font-medium'
                        : isCriticalDown
                          ? 'text-[#ef4444] font-medium'
                          : alloc?.status === 'throttled'
                            ? 'text-[#f59e0b]'
                            : 'text-[#34d399]'
                    }
                  >
                    {alloc?.sosBeaconMode
                      ? `BLE ${alloc.effectiveLatencyMs} ms`
                      : alloc?.deliveredMbps
                        ? `${alloc.effectiveLatencyMs} / ${flow.maxLatencyMs} ms`
                        : 'Offline'}
                  </span>
                </div>

                <div className="w-full h-1 bg-[#262626] rounded-full overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${alloc?.sosBeaconMode ? 100 : pct}%`,
                      backgroundColor: alloc?.sosBeaconMode
                        ? '#38bdf8'
                        : isCriticalDown
                          ? '#ef4444'
                          : alloc?.status === 'throttled'
                            ? '#f59e0b'
                            : meta.color,
                    }}
                  />
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[11px] text-[#666666]">Demand</span>
                  <input
                    type="range"
                    min={40}
                    max={500}
                    step={20}
                    value={flow.demandMbps}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onChangeFlowDemand(flow.id, Number(e.target.value))}
                    className="flex-1 h-1 accent-white bg-[#262626] rounded cursor-pointer"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
