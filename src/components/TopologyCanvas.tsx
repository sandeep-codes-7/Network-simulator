import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Building2,
  HeartPulse,
  Maximize2,
  Minimize2,
  Radio,
  RotateCcw,
  Router,
  Satellite,
  Scissors,
  Server,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  NetworkLink,
  NetworkNode,
  NetworkWorldState,
  PRIORITY_CONFIG,
  ServiceFlow,
} from '../engine/types';

interface TopologyCanvasProps {
  world: NetworkWorldState;
  flows: ServiceFlow[];
  selectedLinkId: string | null;
  selectedNodeId: string | null;
  highlightedFlowId: string | null;
  sabotageMode: boolean;
  compact?: boolean;
  title?: string;
  subtitle?: string;
  accentTone?: 'autonomous' | 'baseline';
  onSelectLink: (linkId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onQuickCutLink: (linkId: string) => void;
  onQuickToggleNode: (nodeId: string) => void;
}

function getLinkStroke(link: NetworkLink): {
  color: string;
  dash?: string;
  width: number;
} {
  if (link.isSatellite) {
    if (link.activeSatellite) {
      return { color: '#f59e0b', dash: '8 4', width: 2.75 };
    }
    return { color: '#333333', dash: '3 6', width: 1.25 };
  }
  if (link.isBleMesh) {
    if (link.activeBleMesh) {
      return { color: '#38bdf8', dash: '2 4', width: 2.25 };
    }
    return { color: '#262626', dash: '2 5', width: 1.1 };
  }
  if (link.manuallyCut) {
    return { color: '#ef4444', dash: '4 4', width: 2 };
  }
  if (link.cascadedOut) {
    return { color: '#dc2626', dash: '2 4', width: 3 };
  }
  if (link.effectiveCapacityMbps <= 0) {
    return { color: '#262626', dash: '4 4', width: 1.5 };
  }
  const baseWidth = Math.max(2, Math.min(5, link.baseCapacityMbps / 240));
  if (link.utilization > 1.0) {
    return { color: '#ef4444', width: baseWidth + 1.25 };
  }
  if (link.utilization >= 0.8) {
    return { color: '#f59e0b', width: baseWidth + 0.25 };
  }
  if (link.usedMbps > 0) {
    return { color: '#10b981', width: baseWidth };
  }
  return { color: '#333333', width: 1.5 };
}

function NodeIcon({ role, offline }: { role: NetworkNode['role']; offline: boolean }) {
  const cls = offline ? 'text-[#666666]' : 'text-[#d4d4d4]';
  switch (role) {
    case 'hospital':
      return <HeartPulse size={16} strokeWidth={1.5} className={offline ? 'text-[#666666]' : 'text-[#ffffff]'} />;
    case 'datacenter':
      return <Server size={16} strokeWidth={1.5} className={cls} />;
    case 'satellite':
      return <Satellite size={16} strokeWidth={1.5} className={cls} />;
    case 'ble_relay':
      return <Bluetooth size={14} strokeWidth={1.5} className={offline ? 'text-[#666666]' : 'text-[#38bdf8]'} />;
    case 'metro':
      return <Building2 size={16} strokeWidth={1.5} className={cls} />;
    case 'gateway':
      return <Radio size={16} strokeWidth={1.5} className={cls} />;
    default:
      return <Router size={16} strokeWidth={1.5} className={cls} />;
  }
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  world,
  flows,
  selectedLinkId,
  selectedNodeId,
  highlightedFlowId,
  sabotageMode,
  compact = false,
  title,
  subtitle,
  accentTone = 'autonomous',
  onSelectLink,
  onSelectNode,
  onQuickCutLink,
  onQuickToggleNode,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const didDragRef = useRef(false);

  useEffect(() => {
    if (!isMaximized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMaximized(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMaximized]);

  const clampZoom = (val: number) => Math.min(2.6, Math.max(0.6, Math.round(val * 100) / 100));

  const handleZoomIn = () => setZoom((z) => clampZoom(z + 0.2));
  const handleZoomOut = () => setZoom((z) => clampZoom(z - 0.2));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setZoom((z) => clampZoom(z + delta));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    didDragRef.current = false;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStartRef.current || !svgRef.current) return;
    const dxPx = e.clientX - dragStartRef.current.x;
    const dyPx = e.clientY - dragStartRef.current.y;
    if (!didDragRef.current && Math.hypot(dxPx, dyPx) > 4) {
      didDragRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    }
    if (!didDragRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = rect.width > 0 ? 980 / rect.width : 1;
    const scaleY = rect.height > 0 ? 530 / rect.height : 1;
    setPan({
      x: dragStartRef.current.panX + dxPx * scaleX,
      y: dragStartRef.current.panY + dyPx * scaleY,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragStartRef.current) {
      dragStartRef.current = null;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const nodesMap = new Map(world.nodes.map((n) => [n.id, n]));

  const highlightedLinks = new Set<string>();
  let highlightColor = '#22d3ee';
  if (highlightedFlowId) {
    const flow = flows.find((f) => f.id === highlightedFlowId);
    const alloc = world.allocations[highlightedFlowId];
    if (flow && alloc) {
      highlightColor = PRIORITY_CONFIG[flow.priority].color;
      for (const p of alloc.paths) {
        for (const lid of p.pathLinkIds) highlightedLinks.add(lid);
      }
    }
  }

  const hospitalSosBle = flows.some(
    (f) => f.target === 'hospital-hub' && f.priority === 'P0' && world.allocations[f.id]?.sosBeaconMode
  );
  const hospitalDegraded =
    !hospitalSosBle &&
    flows.some(
      (f) =>
        f.target === 'hospital-hub' &&
        f.priority === 'P0' &&
        (world.allocations[f.id]?.status === 'disconnected' ||
          world.allocations[f.id]?.status === 'sla_breach')
    );

  return (
    <>
      {isMaximized && (
        <div
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs"
          onClick={() => setIsMaximized(false)}
        />
      )}
      <div
        className={
          isMaximized
            ? 'fixed inset-4 z-50 flex flex-col rounded-2xl border border-white/20 bg-[#111111] overflow-hidden shadow-2xl'
            : 'flex flex-col rounded-2xl border border-white/10 bg-[#111111] overflow-hidden'
        }
      >
      {/* Quiet monochrome instrument header */}
      {title && (
        <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-white/10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  accentTone === 'baseline'
                    ? 'border border-[#737373] bg-transparent'
                    : 'bg-white'
                }`}
              />
              <h2 className="text-sm font-medium text-white truncate">{title}</h2>
            </div>
            {subtitle && (
              <p className="text-xs text-[#737373] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[#737373]">P0/P1</span>
              <span
                className={
                  world.metrics.criticalSurvivalPct >= 95
                    ? 'text-white font-medium'
                    : 'bg-white text-black px-1.5 py-0.5 rounded font-medium'
                }
              >
                {world.metrics.criticalSurvivalPct}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#737373]">Cascades</span>
              <span
                className={
                  world.metrics.cascadingFailuresCount === 0
                    ? 'text-[#a3a3a3]'
                    : 'bg-white text-black px-1.5 py-0.5 rounded font-medium'
                }
              >
                {world.metrics.cascadingFailuresCount}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsMaximized((m) => !m)}
              title={isMaximized ? 'Minimize graph (Esc)' : 'Maximize graph'}
              aria-label={isMaximized ? 'Minimize graph' : 'Maximize graph'}
              className="btn-press h-7 w-7 flex items-center justify-center rounded-md bg-[#1c1c1c] hover:bg-[#262626] border border-white/10 text-[#a3a3a3] hover:text-white cursor-pointer"
            >
              {isMaximized ? (
                <Minimize2 size={14} strokeWidth={1.5} />
              ) : (
                <Maximize2 size={14} strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Staged recovery notice */}
      {world.pendingAutonomousRecovery && (
        <div className="bg-[#1c1c1c] border-b border-white/15 px-4 py-2 flex items-center gap-2 text-xs text-white">
          <AlertTriangle size={16} strokeWidth={1.5} className="text-white shrink-0" />
          <span>
            Outage detected in staged mode. Select{' '}
            <span className="font-medium underline underline-offset-2">Trigger reroute</span> in
            the top bar to restore critical traffic
          </span>
        </div>
      )}

      {/* Pure black topology canvas */}
      <div
        onWheel={handleWheel}
        className={`relative w-full bg-black overflow-hidden ${
          isMaximized ? 'flex-1 min-h-0' : compact ? 'h-[320px]' : 'h-[460px]'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 980 530"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`w-full h-full select-none touch-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          preserveAspectRatio="xMidYMid meet"
        >
          <g
            transform={`translate(${490 + pan.x}, ${265 + pan.y}) scale(${zoom}) translate(-490, -265)`}
          >
          {/* LINKS */}
          {world.links.map((link) => {
            const src = nodesMap.get(link.source);
            const dst = nodesMap.get(link.target);
            if (!src || !dst) return null;

            const style = getLinkStroke(link);
            const isSelected = selectedLinkId === link.id;
            const isHighlighted = highlightedLinks.has(link.id);

            const mx = (src.x + dst.x) / 2;
            const my = (src.y + dst.y) / 2;

            const pathD = link.isSatellite
              ? `M ${src.x} ${src.y} Q ${mx} ${Math.min(src.y, dst.y) - 38} ${dst.x} ${dst.y}`
              : `M ${src.x} ${src.y} L ${dst.x} ${dst.y}`;

            const labelX = mx;
            const labelY = link.isSatellite ? Math.min(src.y, dst.y) - 18 : my;
            const utilPct = Math.round(link.utilization * 100);
            const isOverloaded = link.utilization > 1.0;

            return (
              <g
                key={link.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (didDragRef.current) return;
                  if (sabotageMode) {
                    onQuickCutLink(link.id);
                  } else {
                    onSelectLink(link.id);
                  }
                }}
              >
                {/* Wide click target */}
                <path d={pathD} stroke="transparent" strokeWidth={18} fill="none" />

                {/* Selection rail */}
                {isSelected && (
                  <path
                    d={pathD}
                    stroke="#ffffff"
                    strokeWidth={style.width + 5}
                    strokeOpacity={0.22}
                    fill="none"
                  />
                )}

                {/* Highlighted flow rail */}
                {isHighlighted && (
                  <path
                    d={pathD}
                    stroke={highlightColor}
                    strokeWidth={style.width + 4}
                    strokeOpacity={0.4}
                    fill="none"
                  />
                )}

                {/* Main link stroke */}
                <path
                  d={pathD}
                  stroke={isHighlighted ? highlightColor : style.color}
                  strokeWidth={style.width}
                  strokeDasharray={style.dash}
                  strokeOpacity={
                    (link.isSatellite && !link.activeSatellite) ||
                    (link.isBleMesh && !link.activeBleMesh)
                      ? 0.35
                      : 0.95
                  }
                  fill="none"
                />

                {/* Traffic flow dashes colored by highest priority on link */}
                {link.usedMbps > 0 && !link.manuallyCut && !link.cascadedOut && (
                  <path
                    d={pathD}
                    stroke={
                      link.isBleMesh
                        ? '#bae6fd'
                        : link.isSatellite
                          ? '#fde68a'
                          : link.carryingPriorities.includes('P0')
                            ? '#22d3ee'
                            : link.carryingPriorities.includes('P1')
                              ? '#34d399'
                              : link.carryingPriorities.includes('P2')
                                ? '#818cf8'
                                : '#94a3b8'
                    }
                    strokeWidth={Math.max(1.5, style.width * 0.44)}
                    strokeOpacity={0.95}
                    strokeDasharray="5 19"
                    fill="none"
                    className={
                      link.utilization > 0.9 ? 'animate-dash-flow-fast' : 'animate-dash-flow'
                    }
                  />
                )}

                {/* Circuit ID & state tag */}
                {link.manuallyCut ? (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x="-18"
                      y="-9"
                      width="36"
                      height="18"
                      rx="4"
                      fill="#1f0a0a"
                      stroke="#ef4444"
                      strokeWidth="1"
                    />
                    <text
                      textAnchor="middle"
                      dy="3.5"
                      fill="#fca5a5"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="500"
                    >
                      Cut
                    </text>
                  </g>
                ) : link.cascadedOut ? (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x="-28"
                      y="-9"
                      width="56"
                      height="18"
                      rx="4"
                      fill="#7f1d1d"
                      stroke="#ef4444"
                      strokeWidth="1"
                    />
                    <text
                      textAnchor="middle"
                      dy="3.5"
                      fill="#fecaca"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="600"
                    >
                      Tripped
                    </text>
                  </g>
                ) : (
                  (!link.isSatellite || link.activeSatellite) &&
                  (!link.isBleMesh || link.activeBleMesh) && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <rect
                        x="-28"
                        y="-9"
                        width="56"
                        height="18"
                        rx="4"
                        fill={
                          isOverloaded
                            ? '#7f1d1d'
                            : link.activeBleMesh
                              ? '#082f49'
                              : link.utilization >= 0.8
                                ? '#451a03'
                                : '#0a0a0a'
                        }
                        stroke={
                          isOverloaded
                            ? '#ef4444'
                            : link.activeBleMesh
                              ? '#38bdf8'
                              : link.activeSatellite || link.utilization >= 0.8
                                ? '#f59e0b'
                                : 'rgba(255,255,255,0.16)'
                        }
                        strokeWidth="1"
                      />
                      <text
                        textAnchor="middle"
                        dy="3.5"
                        fill={
                          isOverloaded
                            ? '#fecaca'
                            : link.activeBleMesh
                              ? '#bae6fd'
                              : link.utilization >= 0.8 || link.activeSatellite
                                ? '#fde68a'
                                : '#d4d4d4'
                        }
                        fontSize="10"
                        fontFamily="IBM Plex Mono, monospace"
                        fontWeight={isOverloaded ? '600' : '500'}
                      >
                        {link.activeBleMesh ? `${link.id} SOS` : `${link.id} ${utilPct}%`}
                      </text>
                      {/* Overload stress bar */}
                      {link.overloadStress > 0 && (
                        <g transform="translate(-24, 12)">
                          <rect width="48" height="3" rx="1.5" fill="#262626" />
                          <rect
                            width={(48 * link.overloadStress) / 100}
                            height="3"
                            rx="1.5"
                            fill="#ef4444"
                          />
                        </g>
                      )}
                    </g>
                  )
                )}
              </g>
            );
          })}

          {/* NODES */}
          {world.nodes.map((node) => {
            const isSelected = selectedNodeId === node.id;
            const isHospitalAlert = node.id === 'hospital-hub' && hospitalDegraded;
            const isSat = node.role === 'satellite';
            const isBle = node.role === 'ble_relay';
            const satActive = isSat && world.metrics.activeSatelliteLinks > 0;
            const bleActive = isBle && world.metrics.activeBleLinks > 0;

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (didDragRef.current) return;
                  if (sabotageMode && !isSat) {
                    onQuickToggleNode(node.id);
                  } else {
                    onSelectNode(node.id);
                  }
                }}
              >
                {isSelected && (
                  <circle
                    r={isBle ? 20 : isSat ? 24 : 26}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.25"
                    strokeOpacity={0.75}
                  />
                )}

                <circle
                  r={isBle ? 15 : isSat ? 19 : 21}
                  fill={node.offline ? '#000000' : bleActive ? '#082f49' : '#111111'}
                  stroke={
                    node.offline
                      ? '#525252'
                      : bleActive
                        ? '#38bdf8'
                        : satActive || node.role === 'hospital'
                          ? '#ffffff'
                          : isBle
                            ? 'rgba(56,189,248,0.28)'
                            : 'rgba(255,255,255,0.22)'
                  }
                  strokeDasharray={node.offline ? '3 3' : undefined}
                  strokeWidth="1.5"
                />

                <foreignObject x="-8" y="-8" width="16" height="16" className="pointer-events-none">
                  <div className="w-full h-full flex items-center justify-center">
                    {node.offline ? (
                      <WifiOff size={16} strokeWidth={1.5} className="text-[#666666]" />
                    ) : (
                      <NodeIcon role={node.role} offline={node.offline} />
                    )}
                  </div>
                </foreignObject>

                {/* Node label */}
                <g transform={`translate(0, ${isSat ? -28 : 34})`}>
                  <rect
                    x="-44"
                    y="-9"
                    width="88"
                    height="18"
                    rx="4"
                    fill="#0a0a0a"
                    stroke={node.offline ? '#525252' : 'rgba(255,255,255,0.12)'}
                    strokeWidth="1"
                  />
                  <text
                    textAnchor="middle"
                    dy="3.5"
                    fill={node.offline ? '#737373' : '#ffffff'}
                    fontSize="10.5"
                    fontFamily="IBM Plex Sans, sans-serif"
                    fontWeight="500"
                  >
                    {node.shortName}
                  </text>
                </g>

                {/* Semantic status badge on Hospital/108 hub */}
                {node.id === 'hospital-hub' && (
                  <g transform="translate(0, -34)">
                    <rect
                      x="-48"
                      y="-9"
                      width="96"
                      height="18"
                      rx="4"
                      fill={
                        isHospitalAlert
                          ? '#7f1d1d'
                          : hospitalSosBle
                            ? '#082f49'
                            : '#064e3b'
                      }
                      stroke={
                        isHospitalAlert
                          ? '#ef4444'
                          : hospitalSosBle
                            ? '#38bdf8'
                            : '#10b981'
                      }
                      strokeWidth="1"
                    />
                    <circle
                      cx="-37"
                      cy="0"
                      r="3"
                      fill={
                        isHospitalAlert
                          ? '#ef4444'
                          : hospitalSosBle
                            ? '#38bdf8'
                            : '#10b981'
                      }
                    />
                    <text
                      x="5"
                      textAnchor="middle"
                      dy="3.5"
                      fill={
                        isHospitalAlert
                          ? '#fecaca'
                          : hospitalSosBle
                            ? '#bae6fd'
                            : '#a7f3d0'
                      }
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                      fontWeight="500"
                    >
                      {isHospitalAlert
                        ? '108 degraded'
                        : hospitalSosBle
                          ? '108 SOS (BLE)'
                          : '108 online'}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          </g>
        </svg>

        {/* Top-right magnification & pan controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1 bg-[#0a0a0a]/95 border border-white/10 rounded-lg p-1">
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom out"
            aria-label="Zoom out"
            className="btn-press h-7 w-7 flex items-center justify-center rounded text-[#a3a3a3] hover:text-white hover:bg-[#1c1c1c] cursor-pointer"
          >
            <ZoomOut size={14} strokeWidth={1.5} />
          </button>
          <span className="px-1.5 text-[11px] font-mono tabular-nums text-[#d4d4d4] min-w-[40px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom in"
            aria-label="Zoom in"
            className="btn-press h-7 w-7 flex items-center justify-center rounded text-[#a3a3a3] hover:text-white hover:bg-[#1c1c1c] cursor-pointer"
          >
            <ZoomIn size={14} strokeWidth={1.5} />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={handleResetView}
              title="Reset zoom & pan"
              aria-label="Reset zoom & pan"
              className="btn-press h-7 w-7 flex items-center justify-center rounded text-[#a3a3a3] hover:text-white hover:bg-[#1c1c1c] cursor-pointer border-l border-white/10 ml-0.5 pl-0.5"
            >
              <RotateCcw size={13} strokeWidth={1.5} />
            </button>
          )}
        </div>

        {/* Bottom flow & link color legend */}
        <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-3 bg-[#0a0a0a]/95 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#a3a3a3]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-[2px] bg-[#10b981]" /> Healthy
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-[2px] bg-[#f59e0b]" /> High load / Sat
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-[2px] bg-[#ef4444]" /> Overload / Tripped
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-[2px] border-t border-dotted border-[#38bdf8]" /> BLE SOS
            </span>
            <span className="text-white/20">|</span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22d3ee]" /> P0
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" /> P1
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#818cf8]" /> P2
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#94a3b8]" /> P3
            </span>
          </div>

          {sabotageMode && (
            <div className="flex items-center gap-2 bg-white text-black rounded-lg px-3 py-1.5 text-xs font-medium">
              <Scissors size={16} strokeWidth={1.5} className="text-black" />
              <span>Sabotage active — click any link or node to disconnect</span>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
};
