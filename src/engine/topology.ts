import { DisasterPreset, NetworkLink, NetworkNode, ServiceFlow } from './types';

export function createInitialNodes(): NetworkNode[] {
  return [
    {
      id: 'metro-west',
      name: 'Metro West District',
      shortName: 'Metro-W',
      role: 'metro',
      x: 110,
      y: 280,
      offline: false,
    },
    {
      id: 'gw-north',
      name: 'North Regional Gateway',
      shortName: 'GW-North',
      role: 'gateway',
      x: 310,
      y: 120,
      offline: false,
    },
    {
      id: 'core-west',
      name: 'Core Router West',
      shortName: 'Core-W',
      role: 'core',
      x: 320,
      y: 280,
      offline: false,
    },
    {
      id: 'gw-south',
      name: 'South Regional Gateway',
      shortName: 'GW-South',
      role: 'gateway',
      x: 310,
      y: 440,
      offline: false,
    },
    {
      id: 'core-north',
      name: 'Core Backbone North',
      shortName: 'Core-N',
      role: 'core',
      x: 540,
      y: 145,
      offline: false,
    },
    {
      id: 'core-east',
      name: 'Core Backbone East',
      shortName: 'Core-E',
      role: 'core',
      x: 560,
      y: 300,
      offline: false,
    },
    {
      id: 'gw-coastal',
      name: 'Coastal Relay Hub',
      shortName: 'GW-Coast',
      role: 'gateway',
      x: 550,
      y: 455,
      offline: false,
    },
    {
      id: 'leo-sat',
      name: 'LEO Emergency Satellite',
      shortName: 'LEO-Sat',
      role: 'satellite',
      x: 500,
      y: 42,
      offline: false,
    },
    {
      id: 'hospital-hub',
      name: 'Central Trauma & 108 Hub',
      shortName: '108/Hospital',
      role: 'hospital',
      x: 845,
      y: 135,
      offline: false,
    },
    {
      id: 'dc-primary',
      name: 'National Cloud & Grid DC',
      shortName: 'Grid-DC',
      role: 'datacenter',
      x: 870,
      y: 300,
      offline: false,
    },
    {
      id: 'metro-east',
      name: 'Metro East Residential',
      shortName: 'Metro-E',
      role: 'metro',
      x: 845,
      y: 455,
      offline: false,
    },
    {
      id: 'ble-west',
      name: 'BLE Mesh Cluster West',
      shortName: 'BLE-West',
      role: 'ble_relay',
      x: 215,
      y: 365,
      offline: false,
    },
    {
      id: 'ble-shelter',
      name: 'BLE Shelter Relay',
      shortName: 'BLE-Hub',
      role: 'ble_relay',
      x: 435,
      y: 215,
      offline: false,
    },
    {
      id: 'ble-east',
      name: 'BLE Mesh Cluster East',
      shortName: 'BLE-East',
      role: 'ble_relay',
      x: 700,
      y: 215,
      offline: false,
    },
  ];
}

function makeLink(
  id: string,
  label: string,
  source: string,
  target: string,
  baseCapacityMbps: number,
  baseLatencyMs: number,
  isSatellite = false,
  isBleMesh = false
): NetworkLink {
  return {
    id,
    label,
    source,
    target,
    baseCapacityMbps,
    baseLatencyMs,
    isSatellite,
    isBleMesh,
    manuallyCut: false,
    bandwidthMultiplier: 1.0,
    externalCongestionMbps: 0,
    cascadedOut: false,
    overloadStress: 0,
    usedMbps: 0,
    effectiveCapacityMbps: baseCapacityMbps,
    utilization: 0,
    effectiveLatencyMs: baseLatencyMs,
    activeSatellite: false,
    activeBleMesh: false,
    carryingPriorities: [],
  };
}

export function createInitialLinks(): NetworkLink[] {
  return [
    // Primary trunk (Metro-W -> Core-W -> Core-E -> DC/Hospital)
    makeLink('L1', 'Metro-W ↔ Core-W', 'metro-west', 'core-west', 1200, 6),
    makeLink('L2', 'Metro-W ↔ GW-North', 'metro-west', 'gw-north', 700, 10),
    makeLink('L3', 'Metro-W ↔ GW-South', 'metro-west', 'gw-south', 750, 11),

    // Main Central Trunk (the favorite target for Judge Demo!)
    makeLink('L4', 'Core-W ↔ Core-E (Main Trunk)', 'core-west', 'core-east', 1000, 8),

    // North Ring
    makeLink('L5', 'GW-North ↔ Core-N', 'gw-north', 'core-north', 650, 11),
    makeLink('L6', 'Core-W ↔ Core-N', 'core-west', 'core-north', 550, 10),
    makeLink('L7', 'Core-N ↔ Hospital-108', 'core-north', 'hospital-hub', 600, 9),
    makeLink('L8', 'Core-N ↔ Core-E', 'core-north', 'core-east', 500, 9),

    // South & Coastal Ring
    makeLink('L9', 'Core-W ↔ GW-South', 'core-west', 'gw-south', 600, 10),
    makeLink('L10', 'GW-South ↔ GW-Coast', 'gw-south', 'gw-coastal', 650, 12),
    makeLink('L11', 'Core-E ↔ GW-Coast', 'core-east', 'gw-coastal', 550, 10),

    // East Distribution
    makeLink('L12', 'Core-E ↔ Hospital-108', 'core-east', 'hospital-hub', 600, 8),
    makeLink('L13', 'Core-E ↔ Grid-DC', 'core-east', 'dc-primary', 900, 7),
    makeLink('L14', 'GW-Coast ↔ Metro-E', 'gw-coastal', 'metro-east', 650, 11),
    makeLink('L15', 'Grid-DC ↔ Metro-E', 'dc-primary', 'metro-east', 700, 9),
    makeLink('L16', 'Hospital-108 ↔ Grid-DC', 'hospital-hub', 'dc-primary', 450, 7),

    // Dormant LEO Satellite Emergency Fallback (only used for P0/P1 when terrestrial fails)
    makeLink('SAT-1', 'LEO Sat Uplink (Metro-W)', 'metro-west', 'leo-sat', 240, 38, true),
    makeLink('SAT-2', 'LEO Sat Downlink (108/Hospital)', 'leo-sat', 'hospital-hub', 240, 38, true),
    makeLink('SAT-3', 'LEO Sat Downlink (Grid-DC)', 'leo-sat', 'dc-primary', 200, 40, true),

    // Tier-3 BLE Mesh Phone-to-Phone Relay (SOS Beacon only when Fiber & Satellite fail)
    makeLink('BLE-1', 'BLE Hop (Metro-W ↔ BLE-West)', 'metro-west', 'ble-west', 2, 75, false, true),
    makeLink('BLE-2', 'BLE Hop (BLE-West ↔ BLE-Hub)', 'ble-west', 'ble-shelter', 2, 80, false, true),
    makeLink('BLE-3', 'BLE Hop (BLE-Hub ↔ BLE-East)', 'ble-shelter', 'ble-east', 2, 80, false, true),
    makeLink('BLE-4', 'BLE Hop (BLE-East ↔ 108)', 'ble-east', 'hospital-hub', 2, 75, false, true),
    makeLink('BLE-5', 'BLE Hop (Metro-E ↔ BLE-East)', 'metro-east', 'ble-east', 2, 85, false, true),
  ];
}

export function createInitialFlows(): ServiceFlow[] {
  return [
    {
      id: 'F1',
      name: '108 Emergency Dispatch & Tele-ICU',
      source: 'metro-west',
      target: 'hospital-hub',
      priority: 'P0',
      demandMbps: 140,
      maxLatencyMs: 55,
    },
    {
      id: 'F2',
      name: 'Disaster Command Telemetry',
      source: 'metro-east',
      target: 'hospital-hub',
      priority: 'P0',
      demandMbps: 90,
      maxLatencyMs: 55,
    },
    {
      id: 'F3',
      name: 'National Payment & Grid Control',
      source: 'metro-west',
      target: 'dc-primary',
      priority: 'P1',
      demandMbps: 180,
      maxLatencyMs: 95,
    },
    {
      id: 'F4',
      name: 'Public Emergency Broadcast Sync',
      source: 'gw-south',
      target: 'dc-primary',
      priority: 'P1',
      demandMbps: 130,
      maxLatencyMs: 100,
    },
    {
      id: 'F5',
      name: 'Enterprise VoIP & Tele-Work',
      source: 'metro-west',
      target: 'dc-primary',
      priority: 'P2',
      demandMbps: 240,
      maxLatencyMs: 170,
    },
    {
      id: 'F6',
      name: 'Regional Cloud & Web SaaS',
      source: 'metro-west',
      target: 'metro-east',
      priority: 'P2',
      demandMbps: 220,
      maxLatencyMs: 180,
    },
    {
      id: 'F7',
      name: '4K Consumer Video Streaming',
      source: 'metro-west',
      target: 'dc-primary',
      priority: 'P3',
      demandMbps: 380,
      maxLatencyMs: 400,
    },
    {
      id: 'F8',
      name: 'Bulk Offsite Cloud Backups',
      source: 'metro-west',
      target: 'metro-east',
      priority: 'P3',
      demandMbps: 340,
      maxLatencyMs: 450,
    },
  ];
}

export const DISASTER_PRESETS: DisasterPreset[] = [
  {
    id: 'normal',
    name: 'Normal Operations',
    subtitle: 'All terrestrial fiber healthy',
    description: 'Baseline steady state with all 16 fiber links active and LEO satellite on standby.',
    apply: () => ({
      nodes: createInitialNodes(),
      links: createInitialLinks(),
    }),
  },
  {
    id: 'major-trunk-cut',
    name: 'Major Trunk Cut (Judge Demo)',
    subtitle: 'Severs Core-W ↔ Core-E (1 Gbps)',
    description:
      'Cuts the central 1000 Mbps backbone trunk. Baseline floods the North Ring past 100% causing a cascade; Autonomous sheds P3 and protects 100% of P0/P1.',
    apply: () => {
      const nodes = createInitialNodes();
      const links = createInitialLinks().map((l) =>
        l.id === 'L4' ? { ...l, manuallyCut: true } : l
      );
      return { nodes, links };
    },
  },
  {
    id: 'cascading-storm',
    name: 'Cascading Overload Storm',
    subtitle: 'Trunk cut + South fiber degraded + Congestion',
    description:
      'Combines a central trunk cut with 50% bandwidth damage on the North link and heavy congestion on the South ring to trigger multi-hop cascading failures in Baseline.',
    apply: () => {
      const nodes = createInitialNodes();
      const links = createInitialLinks().map((l) => {
        if (l.id === 'L4') return { ...l, manuallyCut: true };
        if (l.id === 'L5') return { ...l, bandwidthMultiplier: 0.5 };
        if (l.id === 'L10') return { ...l, externalCongestionMbps: 260 };
        return l;
      });
      return { nodes, links };
    },
  },
  {
    id: 'earthquake-sat',
    name: 'Earthquake + Satellite Fallback',
    subtitle: 'Core-E & Core-N offline — Hospital isolated',
    description:
      'Takes out Core Backbone East and Core Backbone North simultaneously, severing terrestrial paths to 108/Hospital and forcing LEO Satellite emergency activation.',
    apply: () => {
      const nodes = createInitialNodes().map((n) =>
        n.id === 'core-east' || n.id === 'core-north'
          ? { ...n, offline: true }
          : n
      );
      const links = createInitialLinks().map((l) =>
        l.id === 'L16' ? { ...l, manuallyCut: true } : l
      );
      return { nodes, links };
    },
  },
  {
    id: 'total-blackout-ble',
    name: 'Total Blackout + BLE Mesh SOS',
    subtitle: 'All core routers & LEO satellite offline',
    description:
      'Simulates total infrastructure and satellite loss. AutoNet switches P0 emergency flows to compressed SOS Beacon Mode over phone-to-phone BLE Mesh relays.',
    apply: () => {
      const offlineIds = new Set([
        'core-west',
        'core-north',
        'core-east',
        'gw-north',
        'gw-south',
        'gw-coastal',
        'dc-primary',
        'leo-sat',
      ]);
      const nodes = createInitialNodes().map((n) =>
        offlineIds.has(n.id) ? { ...n, offline: true } : n
      );
      const links = createInitialLinks();
      return { nodes, links };
    },
  },
];
