export type PriorityTier = 'P0' | 'P1' | 'P2' | 'P3';

export type NodeRole =
  | 'core'
  | 'gateway'
  | 'hospital'
  | 'datacenter'
  | 'metro'
  | 'satellite'
  | 'ble_relay';

export interface PriorityMeta {
  tier: PriorityTier;
  label: string;
  shortLabel: string;
  description: string;
  defaultMaxLatencyMs: number;
  minAcceptableRatio: number; // minimum bandwidth ratio to consider "healthy"
  canUseSatellite: boolean;
  color: string;
  badgeBg: string;
}

export const PRIORITY_CONFIG: Record<PriorityTier, PriorityMeta> = {
  P0: {
    tier: 'P0',
    label: 'P0 — Critical Emergency',
    shortLabel: 'P0 Emergency',
    description: '108 Dispatch, Hospital Tele-ICU, Disaster Command',
    defaultMaxLatencyMs: 55,
    minAcceptableRatio: 0.95,
    canUseSatellite: true,
    color: '#22d3ee',
    badgeBg: 'text-[#22d3ee]',
  },
  P1: {
    tier: 'P1',
    label: 'P1 — Essential Infrastructure',
    shortLabel: 'P1 Essential',
    description: 'Payment Gateways, Power Grid Telemetry, Public Alerts',
    defaultMaxLatencyMs: 100,
    minAcceptableRatio: 0.8,
    canUseSatellite: true,
    color: '#34d399',
    badgeBg: 'text-[#34d399]',
  },
  P2: {
    tier: 'P2',
    label: 'P2 — Standard Interactive',
    shortLabel: 'P2 Standard',
    description: 'Web Apps, VoIP, Enterprise Collaboration',
    defaultMaxLatencyMs: 180,
    minAcceptableRatio: 0.4,
    canUseSatellite: false,
    color: '#818cf8',
    badgeBg: 'text-[#818cf8]',
  },
  P3: {
    tier: 'P3',
    label: 'P3 — Bulk / Entertainment',
    shortLabel: 'P3 Bulk',
    description: '4K Video Streaming, Cloud Backups, OS Updates',
    defaultMaxLatencyMs: 450,
    minAcceptableRatio: 0.0,
    canUseSatellite: false,
    color: '#94a3b8',
    badgeBg: 'text-[#94a3b8]',
  },
};

export const PRIORITY_ORDER: PriorityTier[] = ['P0', 'P1', 'P2', 'P3'];

export interface NetworkNode {
  id: string;
  name: string;
  shortName: string;
  role: NodeRole;
  x: number; // 0..1000 SVG coordinate space
  y: number; // 0..560 SVG coordinate space
  offline: boolean;
}

export interface NetworkLink {
  id: string;
  label: string;
  source: string;
  target: string;
  baseCapacityMbps: number;
  baseLatencyMs: number;
  isSatellite?: boolean;
  isBleMesh?: boolean;
  // Interactive sabotage & dynamic physics state
  manuallyCut: boolean;
  bandwidthMultiplier: number; // 0.1 to 1.0
  externalCongestionMbps: number; // 0 to 600
  // Cascading state
  cascadedOut: boolean;
  overloadStress: number; // 0..100; >= 100 triggers cascadedOut
  // Computed per tick
  usedMbps: number;
  effectiveCapacityMbps: number;
  utilization: number; // 0..n
  effectiveLatencyMs: number;
  activeSatellite?: boolean;
  activeBleMesh?: boolean;
  carryingPriorities: PriorityTier[];
}

export interface ServiceFlow {
  id: string;
  name: string;
  source: string;
  target: string;
  priority: PriorityTier;
  demandMbps: number;
  maxLatencyMs: number;
}

export interface FlowPathAllocation {
  pathNodes: string[];
  pathLinkIds: string[];
  allocatedMbps: number;
  latencyMs: number;
  usesSatellite: boolean;
  usesBleMesh?: boolean;
}

export type FlowStatus = 'healthy' | 'degraded' | 'throttled' | 'disconnected' | 'sla_breach';

export interface FlowAllocationResult {
  flowId: string;
  deliveredMbps: number;
  demandMbps: number;
  deliveryRatio: number;
  effectiveLatencyMs: number;
  slaMet: boolean;
  status: FlowStatus;
  paths: FlowPathAllocation[];
  previousPathKey?: string;
  rerouted: boolean;
  sosBeaconMode?: boolean;
  deprioritizedReason?: string;
}

export type DecisionCategory =
  | 'reroute'
  | 'shed'
  | 'satellite'
  | 'ble_mesh'
  | 'cascade_prevented'
  | 'cascade_trip'
  | 'outage';

export interface DecisionExplanation {
  id: string;
  tick: number;
  timestamp: string;
  category: DecisionCategory;
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  summary: string;
  details: string[];
  affectedFlowIds: string[];
  affectedLinkIds: string[];
}

export interface SimulationMetrics {
  criticalSurvivalPct: number; // P0 + P1 delivered / demand
  p0SurvivalPct: number;
  overallDeliveryPct: number;
  avgP0LatencyMs: number;
  avgOverallLatencyMs: number;
  disconnectedCount: number;
  slaBreachCount: number;
  cascadingFailuresCount: number;
  activeSatelliteLinks: number;
  activeBleLinks: number;
  sosBeaconCount: number;
  recoveryTimeMs: number;
  byPriority: Record<
    PriorityTier,
    {
      demandMbps: number;
      deliveredMbps: number;
      survivalPct: number;
      avgLatencyMs: number;
    }
  >;
}

export type RoutingStrategy = 'baseline' | 'autonomous';

export interface NetworkWorldState {
  strategy: RoutingStrategy;
  tick: number;
  nodes: NetworkNode[];
  links: NetworkLink[];
  allocations: Record<string, FlowAllocationResult>;
  metrics: SimulationMetrics;
  explanations: DecisionExplanation[];
  pendingAutonomousRecovery: boolean;
}

export interface DisasterPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  apply: (
    nodes: NetworkNode[],
    links: NetworkLink[]
  ) => { nodes: NetworkNode[]; links: NetworkLink[] };
}

export interface BenchmarkRunComparison {
  runIndex: number;
  eventsDescription: string;
  baselineCriticalPct: number;
  autonomousCriticalPct: number;
  baselineOverallPct: number;
  autonomousOverallPct: number;
  baselineCascades: number;
  autonomousCascades: number;
  baselineP0LatencyMs: number;
  autonomousP0LatencyMs: number;
  autonomousRecoveryMs: number;
}

export interface BenchmarkSummary {
  seed: string;
  numRuns: number;
  runs: BenchmarkRunComparison[];
  avgBaselineCriticalPct: number;
  avgAutonomousCriticalPct: number;
  avgBaselineOverallPct: number;
  avgAutonomousOverallPct: number;
  totalBaselineCascades: number;
  totalAutonomousCascades: number;
  avgBaselineP0LatencyMs: number;
  avgAutonomousP0LatencyMs: number;
  avgAutonomousRecoveryMs: number;
}
