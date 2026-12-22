import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Columns2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Zap,
} from 'lucide-react';
import {
  createInitialFlows,
  createInitialLinks,
  createInitialNodes,
  DISASTER_PRESETS,
} from './engine/topology';
import { createInitialWorldState, stepSimulation } from './engine/solver';
import {
  NetworkLink,
  NetworkNode,
  NetworkWorldState,
  PriorityTier,
  ServiceFlow,
} from './engine/types';
import { TopologyCanvas } from './components/TopologyCanvas';
import { SabotagePanel } from './components/SabotagePanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { BenchmarkLab } from './components/BenchmarkLab';

type ViewMode = 'live' | 'twin' | 'benchmark';

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('twin');
  const [flows, setFlows] = useState<ServiceFlow[]>(() => createInitialFlows());

  const [autonomousWorld, setAutonomousWorld] = useState<NetworkWorldState>(() =>
    createInitialWorldState(
      'autonomous',
      createInitialNodes(),
      createInitialLinks(),
      createInitialFlows()
    )
  );
  const [baselineWorld, setBaselineWorld] = useState<NetworkWorldState>(() =>
    createInitialWorldState(
      'baseline',
      createInitialNodes(),
      createInitialLinks(),
      createInitialFlows()
    )
  );

  const [autoHeal, setAutoHeal] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [sabotageMode, setSabotageMode] = useState<boolean>(false);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>('L4');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [highlightedFlowId, setHighlightedFlowId] = useState<string | null>(null);
  const [activePresetId, setActivePresetId] = useState<string>('normal');

  const applyTopologyMutation = useCallback(
    (
      mutate: (
        nodes: NetworkNode[],
        links: NetworkLink[]
      ) => { nodes: NetworkNode[]; links: NetworkLink[] },
      isFailureEvent = true
    ) => {
      setBaselineWorld((prev) => {
        const { nodes, links } = mutate(
          prev.nodes.map((n) => ({ ...n })),
          prev.links.map((l) => ({ ...l }))
        );
        return stepSimulation({ ...prev, nodes, links }, flows);
      });

      setAutonomousWorld((prev) => {
        const { nodes, links } = mutate(
          prev.nodes.map((n) => ({ ...n })),
          prev.links.map((l) => ({ ...l }))
        );
        const shouldFreeze = !autoHeal && isFailureEvent;
        return stepSimulation(
          { ...prev, nodes, links },
          flows,
          { freezeAutonomous: shouldFreeze }
        );
      });
    },
    [autoHeal, flows]
  );

  useEffect(() => {
    if (!isRunning || viewMode === 'benchmark') return;
    const timer = window.setInterval(() => {
      setBaselineWorld((prev) => stepSimulation(prev, flows));
      setAutonomousWorld((prev) =>
        stepSimulation(prev, flows, {
          freezeAutonomous: prev.pendingAutonomousRecovery && !autoHeal,
        })
      );
    }, 1100);
    return () => window.clearInterval(timer);
  }, [isRunning, viewMode, flows, autoHeal]);

  const handleTriggerAutonomousReroute = () => {
    setAutonomousWorld((prev) =>
      stepSimulation(prev, flows, {
        freezeAutonomous: false,
        justTriggeredRecovery: true,
      })
    );
  };

  const handleToggleLinkCut = (linkId: string) => {
    setActivePresetId('custom');
    applyTopologyMutation((nodes, links) => {
      const nextLinks = links.map((l) => {
        if (l.id !== linkId) return l;
        const currentlyDown = l.manuallyCut || l.cascadedOut;
        return {
          ...l,
          manuallyCut: !currentlyDown,
          cascadedOut: false,
          overloadStress: 0,
        };
      });
      return { nodes, links: nextLinks };
    }, true);
  };

  const handleChangeLinkBandwidth = (linkId: string, multiplier: number) => {
    setActivePresetId('custom');
    applyTopologyMutation(
      (nodes, links) => ({
        nodes,
        links: links.map((l) =>
          l.id === linkId ? { ...l, bandwidthMultiplier: multiplier } : l
        ),
      }),
      true
    );
  };

  const handleChangeLinkCongestion = (linkId: string, congestionMbps: number) => {
    setActivePresetId('custom');
    applyTopologyMutation(
      (nodes, links) => ({
        nodes,
        links: links.map((l) =>
          l.id === linkId ? { ...l, externalCongestionMbps: congestionMbps } : l
        ),
      }),
      true
    );
  };

  const handleToggleNodeOffline = (nodeId: string) => {
    setActivePresetId('custom');
    applyTopologyMutation(
      (nodes, links) => ({
        nodes: nodes.map((n) => (n.id === nodeId ? { ...n, offline: !n.offline } : n)),
        links,
      }),
      true
    );
  };

  const handleChangeFlowPriority = (flowId: string, priority: PriorityTier) => {
    const nextFlows = flows.map((f) => (f.id === flowId ? { ...f, priority } : f));
    setFlows(nextFlows);
    setBaselineWorld((prev) => stepSimulation(prev, nextFlows));
    setAutonomousWorld((prev) =>
      stepSimulation(prev, nextFlows, {
        freezeAutonomous: false,
        justTriggeredRecovery: true,
      })
    );
  };

  const handleChangeFlowDemand = (flowId: string, demandMbps: number) => {
    const nextFlows = flows.map((f) => (f.id === flowId ? { ...f, demandMbps } : f));
    setFlows(nextFlows);
    setBaselineWorld((prev) => stepSimulation(prev, nextFlows));
    setAutonomousWorld((prev) => stepSimulation(prev, nextFlows));
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = DISASTER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);

    const isDisaster = presetId !== 'normal';
    const baseInit = preset.apply(createInitialNodes(), createInitialLinks());
    const autoInit = preset.apply(createInitialNodes(), createInitialLinks());

    if (!isDisaster) {
      setBaselineWorld(createInitialWorldState('baseline', baseInit.nodes, baseInit.links, flows));
      setAutonomousWorld(
        createInitialWorldState('autonomous', autoInit.nodes, autoInit.links, flows)
      );
      return;
    }

    const healthyAuto = createInitialWorldState(
      'autonomous',
      createInitialNodes(),
      createInitialLinks(),
      flows
    );
    const healthyBase = createInitialWorldState(
      'baseline',
      createInitialNodes(),
      createInitialLinks(),
      flows
    );

    setBaselineWorld(
      stepSimulation({ ...healthyBase, nodes: baseInit.nodes, links: baseInit.links }, flows)
    );
    setAutonomousWorld(
      stepSimulation(
        { ...healthyAuto, nodes: autoInit.nodes, links: autoInit.links },
        flows,
        {
          freezeAutonomous: !autoHeal,
          justTriggeredRecovery: autoHeal,
        }
      )
    );
  };

  const handleReset = () => {
    const defaultFlows = createInitialFlows();
    setFlows(defaultFlows);
    setActivePresetId('normal');
    setSelectedLinkId('L4');
    setSelectedNodeId(null);
    setBaselineWorld(
      createInitialWorldState('baseline', createInitialNodes(), createInitialLinks(), defaultFlows)
    );
    setAutonomousWorld(
      createInitialWorldState(
        'autonomous',
        createInitialNodes(),
        createInitialLinks(),
        defaultFlows
      )
    );
  };

  const selectedLink = selectedLinkId
    ? autonomousWorld.links.find((l) => l.id === selectedLinkId) ?? null
    : null;
  const selectedNode = selectedNodeId
    ? autonomousWorld.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col">
      {/* Pure black 56px instrument header */}
      <header className="sticky top-0 z-30 min-h-14 border-b border-white/10 bg-black px-6 py-2 flex items-center">
        <div className="max-w-[1536px] w-full mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Flat monochrome wordmark with signature 6px dot */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-white" />
              <span className="text-base font-semibold tracking-tight text-white">
                AutoNet
              </span>
            </div>

            {/* Quiet navigation */}
            <nav className="flex items-center gap-1">
              <button
                onClick={() => setViewMode('live')}
                className={`btn-press h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${viewMode === 'live'
                  ? 'bg-[#1c1c1c] text-white border border-white/15'
                  : 'text-[#a3a3a3] hover:text-white border border-transparent'
                  }`}
              >
                <Activity size={16} strokeWidth={1.5} className="text-[#737373]" />
                <span>Live map</span>
              </button>
              <button
                onClick={() => setViewMode('twin')}
                className={`btn-press h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${viewMode === 'twin'
                  ? 'bg-[#1c1c1c] text-white border border-white/15'
                  : 'text-[#a3a3a3] hover:text-white border border-transparent'
                  }`}
              >
                <Columns2 size={16} strokeWidth={1.5} className="text-[#737373]" />
                <span>Twin comparison</span>
              </button>
              <button
                onClick={() => setViewMode('benchmark')}
                className={`btn-press h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${viewMode === 'benchmark'
                  ? 'bg-[#1c1c1c] text-white border border-white/15'
                  : 'text-[#a3a3a3] hover:text-white border border-transparent'
                  }`}
              >
                <BarChart3 size={16} strokeWidth={1.5} className="text-[#737373]" />
                <span>Seeded benchmark</span>
              </button>
              <span className='btn-press h-8 flex items-center gap-2 px-3 rounded-lg text-xs font-medium cursor-pointer text-[#a3a3a3] hover:text-white border border-transparent'>
                <a href="https://github.com/sandeep-codes-7/ble-mesh/releases/tag/release" target="_blank">BLE mesh</a>
              </span>
            </nav>
          </div>

          {/* Right controls */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activePresetId}
              onChange={(e) => handleApplyPreset(e.target.value)}
              aria-label="Disaster scenario"
              className="h-9 bg-[#111111] border border-white/15 rounded-lg px-3 text-xs text-white cursor-pointer focus:outline-none focus:border-white"
            >
              {DISASTER_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#111111]">
                  {p.name}
                </option>
              ))}
              {activePresetId === 'custom' && (
                <option value="custom" className="bg-[#111111]">
                  Custom outage
                </option>
              )}
            </select>

            <button
              onClick={() => setSabotageMode((s) => !s)}
              className={`btn-press btn-dark-depth h-9 flex items-center gap-2 px-3 rounded-lg text-xs font-medium border cursor-pointer ${sabotageMode
                ? 'bg-white text-black border-white'
                : 'bg-[#1c1c1c] text-white border-white/10 hover:bg-[#262626]'
                }`}
            >
              <Scissors
                size={16}
                strokeWidth={1.5}
                className={sabotageMode ? 'text-black' : 'text-[#a3a3a3]'}
              />
              <span>Sabotage</span>
            </button>

            <button
              onClick={() => {
                const next = !autoHeal;
                setAutoHeal(next);
                if (next && autonomousWorld.pendingAutonomousRecovery) {
                  handleTriggerAutonomousReroute();
                }
              }}
              className="btn-press btn-dark-depth h-9 flex items-center gap-2 px-3 rounded-lg text-xs font-medium bg-[#1c1c1c] hover:bg-[#262626] text-white border border-white/10 cursor-pointer"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${autoHeal ? 'bg-white' : 'border border-[#a3a3a3] bg-transparent'
                  }`}
              />
              <span>{autoHeal ? 'Auto-heal' : 'Staged demo'}</span>
            </button>

            {/* Primary monochrome action */}
            <button
              onClick={handleTriggerAutonomousReroute}
              className={`btn-press h-9 flex items-center gap-2 px-4 rounded-lg text-xs font-medium bg-white hover:bg-[#e5e5e5] text-black cursor-pointer ${autonomousWorld.pendingAutonomousRecovery
                ? 'ring-2 ring-white/50 ring-offset-2 ring-offset-black'
                : ''
                }`}
            >
              <Zap size={16} strokeWidth={1.5} />
              <span>Trigger reroute</span>
            </button>

            <button
              onClick={() => setIsRunning((r) => !r)}
              aria-label={isRunning ? 'Pause simulation' : 'Resume simulation'}
              className="btn-press btn-dark-depth h-9 w-9 flex items-center justify-center rounded-lg bg-[#1c1c1c] hover:bg-[#262626] border border-white/10 text-[#a3a3a3] hover:text-white cursor-pointer"
            >
              {isRunning ? (
                <Pause size={16} strokeWidth={1.5} />
              ) : (
                <Play size={16} strokeWidth={1.5} />
              )}
            </button>

            <button
              onClick={handleReset}
              aria-label="Reset topology"
              className="btn-press btn-dark-depth h-9 w-9 flex items-center justify-center rounded-lg bg-[#1c1c1c] hover:bg-[#262626] border border-white/10 text-[#a3a3a3] hover:text-white cursor-pointer"
            >
              <RotateCcw size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 max-w-[1536px] w-full mx-auto p-6">
        {viewMode === 'benchmark' ? (
          <BenchmarkLab flows={flows} />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Left panel */}
            <div className="xl:col-span-3 xl:h-[calc(100vh-104px)] xl:sticky xl:top-20">
              <SabotagePanel
                world={autonomousWorld}
                flows={flows}
                selectedLink={selectedLink}
                selectedNode={selectedNode}
                highlightedFlowId={highlightedFlowId}
                onHighlightFlow={setHighlightedFlowId}
                onToggleLinkCut={handleToggleLinkCut}
                onChangeLinkBandwidth={handleChangeLinkBandwidth}
                onChangeLinkCongestion={handleChangeLinkCongestion}
                onToggleNodeOffline={handleToggleNodeOffline}
                onChangeFlowPriority={handleChangeFlowPriority}
                onChangeFlowDemand={handleChangeFlowDemand}
              />
            </div>

            {/* Center topology stage */}
            <div className="xl:col-span-6 space-y-4">
              {viewMode === 'twin' ? (
                <div className="grid grid-cols-1 gap-4">
                  <TopologyCanvas
                    world={autonomousWorld}
                    flows={flows}
                    selectedLinkId={selectedLinkId}
                    selectedNodeId={selectedNodeId}
                    highlightedFlowId={highlightedFlowId}
                    sabotageMode={sabotageMode}
                    compact
                    accentTone="autonomous"
                    title="AutoNet autonomous routing"
                    subtitle="Priority CSPF, multi-path splitting, 88% Cascade Guard, LEO satellite & BLE Mesh SOS"
                    onSelectLink={(id) => {
                      setSelectedLinkId(id);
                      setSelectedNodeId(null);
                    }}
                    onSelectNode={(id) => {
                      setSelectedNodeId(id);
                      setSelectedLinkId(null);
                    }}
                    onQuickCutLink={handleToggleLinkCut}
                    onQuickToggleNode={handleToggleNodeOffline}
                  />

                  <TopologyCanvas
                    world={baselineWorld}
                    flows={flows}
                    selectedLinkId={selectedLinkId}
                    selectedNodeId={selectedNodeId}
                    highlightedFlowId={highlightedFlowId}
                    sabotageMode={sabotageMode}
                    compact
                    accentTone="baseline"
                    title="Baseline routing (OSPF)"
                    subtitle="Shortest-path routing without priority preemption or overload protection"
                    onSelectLink={(id) => {
                      setSelectedLinkId(id);
                      setSelectedNodeId(null);
                    }}
                    onSelectNode={(id) => {
                      setSelectedNodeId(id);
                      setSelectedLinkId(null);
                    }}
                    onQuickCutLink={handleToggleLinkCut}
                    onQuickToggleNode={handleToggleNodeOffline}
                  />
                </div>
              ) : (
                <TopologyCanvas
                  world={autonomousWorld}
                  flows={flows}
                  selectedLinkId={selectedLinkId}
                  selectedNodeId={selectedNodeId}
                  highlightedFlowId={highlightedFlowId}
                  sabotageMode={sabotageMode}
                  accentTone="autonomous"
                  title="Regional network topology"
                  subtitle="Select any link or router to inspect, or enable Sabotage to sever links directly"
                  onSelectLink={(id) => {
                    setSelectedLinkId(id);
                    setSelectedNodeId(null);
                  }}
                  onSelectNode={(id) => {
                    setSelectedNodeId(id);
                    setSelectedLinkId(null);
                  }}
                  onQuickCutLink={handleToggleLinkCut}
                  onQuickToggleNode={handleToggleNodeOffline}
                />
              )}

              {/* Scenario quick bar */}
              <div className="rounded-xl border border-white/10 bg-[#111111] p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#a3a3a3]">Failure presets</span>
                <div className="flex flex-wrap gap-2">
                  {DISASTER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => handleApplyPreset(preset.id)}
                      className={`btn-press h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${activePresetId === preset.id
                        ? 'bg-white text-black border-white'
                        : 'bg-[#0a0a0a] text-[#a3a3a3] border-white/10 hover:text-white'
                        }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right telemetry and audit panel */}
            <div className="xl:col-span-3 xl:h-[calc(100vh-104px)] xl:sticky xl:top-20">
              <TelemetryPanel
                autonomousWorld={autonomousWorld}
                baselineWorld={baselineWorld}
                onHighlightFlow={setHighlightedFlowId}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
