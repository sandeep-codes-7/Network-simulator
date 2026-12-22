import {
  DecisionExplanation,
  FlowAllocationResult,
  FlowPathAllocation,
  NetworkLink,
  NetworkNode,
  NetworkWorldState,
  PRIORITY_CONFIG,
  PRIORITY_ORDER,
  PriorityTier,
  RoutingStrategy,
  ServiceFlow,
  SimulationMetrics,
} from './types';

export const CASCADE_GUARD_CAP = 0.88; // Autonomous keeps terrestrial links <= 88% to prevent cascading trips
const SATELLITE_CAP = 0.95;

export function getEffectiveCapacity(link: NetworkLink, nodesMap: Map<string, NetworkNode>): number {
  if (link.manuallyCut || link.cascadedOut) return 0;
  const src = nodesMap.get(link.source);
  const dst = nodesMap.get(link.target);
  if (!src || !dst || src.offline || dst.offline) return 0;
  return Math.max(0, Math.round(link.baseCapacityMbps * link.bandwidthMultiplier));
}

export function computeEffectiveLatency(baseLatencyMs: number, utilization: number): number {
  const clamped = Math.max(0, Math.min(utilization, 2.0));
  // Non-linear queueing delay curve (BPR-like)
  const queueingFactor = 1 + 2.4 * Math.pow(clamped, 4);
  return Math.round(baseLatencyMs * queueingFactor * 10) / 10;
}

interface CandidatePath {
  nodes: string[];
  linkIds: string[];
  baseLatencyMs: number;
  usesSatellite: boolean;
  usesBleMesh: boolean;
}

/**
 * Finds up to K loop-free candidate paths ordered by effective cost using Yen-style BFS/Dijkstra search.
 */
function findCandidatePaths(
  source: string,
  target: string,
  nodesMap: Map<string, NetworkNode>,
  links: NetworkLink[],
  allowSatellite: boolean,
  linkLoads: Map<string, number>,
  enforceCascadeGuard: boolean,
  maxPaths = 5,
  allowBleMesh = false
): CandidatePath[] {
  const srcNode = nodesMap.get(source);
  const dstNode = nodesMap.get(target);
  if (!srcNode || !dstNode || srcNode.offline || dstNode.offline) return [];

  // Build adjacency list of usable links
  const adj = new Map<string, { neighbor: string; link: NetworkLink; cost: number }[]>();
  for (const link of links) {
    if (link.isSatellite && !allowSatellite) continue;
    if (link.isBleMesh && !allowBleMesh) continue;
    const cap = getEffectiveCapacity(link, nodesMap);
    if (cap <= 0) continue;

    const currentLoad = linkLoads.get(link.id) ?? 0;
    const capLimit = link.isSatellite || link.isBleMesh ? cap * SATELLITE_CAP : cap * CASCADE_GUARD_CAP;
    if (enforceCascadeGuard && currentLoad >= capLimit - 1) continue;

    const util = cap > 0 ? currentLoad / cap : 2;
    // Cost penalizes high utilization, satellite links, and BLE mesh hops
    const satPenalty = link.isSatellite ? 120 : 0;
    const blePenalty = link.isBleMesh ? 200 : 0;
    const loadPenalty = enforceCascadeGuard ? Math.pow(util, 2) * 35 : 0;
    const cost = link.baseLatencyMs + loadPenalty + satPenalty + blePenalty;

    if (!adj.has(link.source)) adj.set(link.source, []);
    if (!adj.has(link.target)) adj.set(link.target, []);
    adj.get(link.source)!.push({ neighbor: link.target, link, cost });
    adj.get(link.target)!.push({ neighbor: link.source, link, cost });
  }

  // Priority queue best-first search for up to maxPaths loop-free simple paths
  interface QueueItem {
    node: string;
    cost: number;
    nodes: string[];
    linkIds: string[];
    baseLatencyMs: number;
    usesSatellite: boolean;
    usesBleMesh: boolean;
  }

  const queue: QueueItem[] = [
    {
      node: source,
      cost: 0,
      nodes: [source],
      linkIds: [],
      baseLatencyMs: 0,
      usesSatellite: false,
      usesBleMesh: false,
    },
  ];

  const results: CandidatePath[] = [];
  const seenSignatures = new Set<string>();
  let expansions = 0;
  const MAX_EXPANSIONS = 320;

  while (queue.length > 0 && results.length < maxPaths && expansions < MAX_EXPANSIONS) {
    // Pop lowest cost item
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].cost < queue[bestIdx].cost) bestIdx = i;
    }
    const curr = queue.splice(bestIdx, 1)[0];
    expansions++;

    if (curr.node === target) {
      const sig = curr.linkIds.join('>');
      if (!seenSignatures.has(sig)) {
        seenSignatures.add(sig);
        results.push({
          nodes: curr.nodes,
          linkIds: curr.linkIds,
          baseLatencyMs: curr.baseLatencyMs,
          usesSatellite: curr.usesSatellite,
          usesBleMesh: curr.usesBleMesh,
        });
      }
      continue;
    }

    if (curr.nodes.length >= 7) continue; // Keep paths realistic (<= 6 hops TTL)

    const neighbors = adj.get(curr.node) ?? [];
    for (const edge of neighbors) {
      if (curr.nodes.includes(edge.neighbor)) continue;
      queue.push({
        node: edge.neighbor,
        cost: curr.cost + edge.cost,
        nodes: [...curr.nodes, edge.neighbor],
        linkIds: [...curr.linkIds, edge.link.id],
        baseLatencyMs: curr.baseLatencyMs + edge.link.baseLatencyMs,
        usesSatellite: curr.usesSatellite || Boolean(edge.link.isSatellite),
        usesBleMesh: curr.usesBleMesh || Boolean(edge.link.isBleMesh),
      });
    }
  }

  return results;
}

function getPathKey(paths: FlowPathAllocation[]): string {
  return paths.map((p) => p.pathLinkIds.join('-')).sort().join('|');
}

function nowTimeString(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

/**
 * Advances one simulation tick for a given world state and routing strategy.
 * If `freezeRouting` is true (Staged Judge Demo mode after a sabotage),
 * existing routes stay frozen until the judge clicks "Trigger Autonomous Reroute".
 */
export function stepSimulation(
  prevState: NetworkWorldState,
  flows: ServiceFlow[],
  options?: {
    freezeAutonomous?: boolean;
    justTriggeredRecovery?: boolean;
  }
): NetworkWorldState {
  const startTime = performance.now();
  const nextTick = prevState.tick + 1;
  const strategy: RoutingStrategy = prevState.strategy;

  const nodes = prevState.nodes.map((n) => ({ ...n }));
  const nodesMap = new Map(nodes.map((n) => [n.id, n]));
  const links = prevState.links.map((l) => ({
    ...l,
    effectiveCapacityMbps: getEffectiveCapacity(l, nodesMap),
    usedMbps: 0,
    utilization: 0,
    activeSatellite: false,
    activeBleMesh: false,
    carryingPriorities: [] as PriorityTier[],
  }));
  const linksMap = new Map(links.map((l) => [l.id, l]));

  // Start link loads with external injected congestion
  const linkLoads = new Map<string, number>();
  for (const link of links) {
    linkLoads.set(link.id, link.effectiveCapacityMbps > 0 ? link.externalCongestionMbps : 0);
  }

  const allocations: Record<string, FlowAllocationResult> = {};
  const newExplanations: DecisionExplanation[] = [];

  // Track which links have high priority load so we can explain why P3 was shed
  const linkProtectedFlows = new Map<string, string[]>();

  if (strategy === 'baseline' || options?.freezeAutonomous) {
    // BASELINE (OSPF): Every flow takes the single shortest terrestrial path regardless of capacity/priority
    for (const flow of flows) {
      const prevAlloc = prevState.allocations[flow.id];
      let chosenPath: CandidatePath | undefined;

      if (options?.freezeAutonomous && prevAlloc && prevAlloc.paths.length > 0) {
        // Keep previous route if all its links are still up; otherwise it breaks immediately!
        const intactPaths = prevAlloc.paths.filter((p) =>
          p.pathLinkIds.every((lid) => {
            const lk = linksMap.get(lid);
            return lk && lk.effectiveCapacityMbps > 0;
          })
        );
        if (intactPaths.length > 0) {
          chosenPath = {
            nodes: intactPaths[0].pathNodes,
            linkIds: intactPaths[0].pathLinkIds,
            baseLatencyMs: intactPaths[0].pathLinkIds.reduce(
              (acc, lid) => acc + (linksMap.get(lid)?.baseLatencyMs ?? 10),
              0
            ),
            usesSatellite: intactPaths[0].usesSatellite,
            usesBleMesh: Boolean(intactPaths[0].usesBleMesh),
          };
        }
      } else {
        const candidates = findCandidatePaths(
          flow.source,
          flow.target,
          nodesMap,
          links,
          false, // Baseline never uses emergency LEO satellite
          linkLoads,
          false, // Baseline ignores capacity/Cascade Guard
          1
        );
        chosenPath = candidates[0];
      }

      if (!chosenPath) {
        allocations[flow.id] = {
          flowId: flow.id,
          deliveredMbps: 0,
          demandMbps: flow.demandMbps,
          deliveryRatio: 0,
          effectiveLatencyMs: 0,
          slaMet: false,
          status: 'disconnected',
          paths: [],
          rerouted: false,
          deprioritizedReason: options?.freezeAutonomous
            ? 'Primary route severed — awaiting Autonomous Reroute trigger.'
            : 'No terrestrial path available (Baseline has no satellite fallback).',
        };
        continue;
      }

      // Dump full demand onto chosen path (OSPF blind load)
      for (const lid of chosenPath.linkIds) {
        linkLoads.set(lid, (linkLoads.get(lid) ?? 0) + flow.demandMbps);
        const lk = linksMap.get(lid)!;
        if (!lk.carryingPriorities.includes(flow.priority)) {
          lk.carryingPriorities.push(flow.priority);
        }
      }

      allocations[flow.id] = {
        flowId: flow.id,
        deliveredMbps: flow.demandMbps, // Will be adjusted below for congestion packet drops
        demandMbps: flow.demandMbps,
        deliveryRatio: 1,
        effectiveLatencyMs: chosenPath.baseLatencyMs,
        slaMet: true,
        status: 'healthy',
        paths: [
          {
            pathNodes: chosenPath.nodes,
            pathLinkIds: chosenPath.linkIds,
            allocatedMbps: flow.demandMbps,
            latencyMs: chosenPath.baseLatencyMs,
            usesSatellite: chosenPath.usesSatellite,
          },
        ],
        rerouted: false,
      };
    }

    // Compute link utilization, congestion drops (blind fair-share drop hurts P0 too!), and latencies
    for (const link of links) {
      const load = linkLoads.get(link.id) ?? 0;
      link.usedMbps = Math.round(load);
      link.utilization =
        link.effectiveCapacityMbps > 0 ? load / link.effectiveCapacityMbps : 0;
      link.effectiveLatencyMs =
        link.effectiveCapacityMbps > 0
          ? computeEffectiveLatency(link.baseLatencyMs, link.utilization)
          : 0;
    }

    for (const flow of flows) {
      const alloc = allocations[flow.id];
      if (!alloc || alloc.paths.length === 0) continue;
      const p = alloc.paths[0];
      let maxUtilOnPath = 0;
      let totalLat = 0;
      for (const lid of p.pathLinkIds) {
        const lk = linksMap.get(lid)!;
        maxUtilOnPath = Math.max(maxUtilOnPath, lk.utilization);
        totalLat += lk.effectiveLatencyMs;
      }

      const dropFactor = maxUtilOnPath > 1.0 ? 1 / maxUtilOnPath : 1.0;
      const delivered = Math.round(flow.demandMbps * dropFactor);
      const ratio = flow.demandMbps > 0 ? delivered / flow.demandMbps : 1;
      const slaMet =
        ratio >= PRIORITY_CONFIG[flow.priority].minAcceptableRatio &&
        totalLat <= flow.maxLatencyMs;

      p.allocatedMbps = delivered;
      p.latencyMs = Math.round(totalLat * 10) / 10;
      alloc.deliveredMbps = delivered;
      alloc.deliveryRatio = ratio;
      alloc.effectiveLatencyMs = p.latencyMs;
      alloc.slaMet = slaMet;
      alloc.status =
        ratio === 0
          ? 'disconnected'
          : !slaMet
            ? 'sla_breach'
            : ratio < 0.98
              ? 'degraded'
              : 'healthy';
    }
  } else {
    // AUTONOMOUS INTELLIGENCE ENGINE:
    // Priority-Preemptive CSPF + Multi-Path Flow Splitting + Cascade Guard + LEO Satellite Fallback
    const sortedFlows = [...flows].sort(
      (a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority)
    );

    for (const flow of sortedFlows) {
      const meta = PRIORITY_CONFIG[flow.priority];
      let remaining = flow.demandMbps;
      const flowPaths: FlowPathAllocation[] = [];

      // Step 1: Try terrestrial paths first with Cascade Guard enforced
      const terrestrialCandidates = findCandidatePaths(
        flow.source,
        flow.target,
        nodesMap,
        links,
        false,
        linkLoads,
        true,
        5
      );

      // Sort candidates: prefer SLA-compliant & lowest current latency
      terrestrialCandidates.sort((a, b) => {
        const latA = a.linkIds.reduce((sum, lid) => {
          const lk = linksMap.get(lid)!;
          const u = lk.effectiveCapacityMbps > 0 ? (linkLoads.get(lid) ?? 0) / lk.effectiveCapacityMbps : 2;
          return sum + computeEffectiveLatency(lk.baseLatencyMs, u);
        }, 0);
        const latB = b.linkIds.reduce((sum, lid) => {
          const lk = linksMap.get(lid)!;
          const u = lk.effectiveCapacityMbps > 0 ? (linkLoads.get(lid) ?? 0) / lk.effectiveCapacityMbps : 2;
          return sum + computeEffectiveLatency(lk.baseLatencyMs, u);
        }, 0);
        return latA - latB;
      });

      // Multi-path allocation across up to 3 terrestrial paths
      for (const cand of terrestrialCandidates) {
        if (remaining <= 0.5 || flowPaths.length >= 3) break;

        // Bottleneck safe headroom on this path
        let bottleneckHeadroom = Infinity;
        for (const lid of cand.linkIds) {
          const lk = linksMap.get(lid)!;
          const safeCap = lk.effectiveCapacityMbps * CASCADE_GUARD_CAP;
          const headroom = Math.max(0, safeCap - (linkLoads.get(lid) ?? 0));
          bottleneckHeadroom = Math.min(bottleneckHeadroom, headroom);
        }

        if (bottleneckHeadroom < 5) continue;

        const take = Math.min(remaining, Math.floor(bottleneckHeadroom));
        if (take <= 0) continue;

        let pathLat = 0;
        for (const lid of cand.linkIds) {
          const newLoad = (linkLoads.get(lid) ?? 0) + take;
          linkLoads.set(lid, newLoad);
          const lk = linksMap.get(lid)!;
          if (!lk.carryingPriorities.includes(flow.priority)) {
            lk.carryingPriorities.push(flow.priority);
          }
          if (flow.priority === 'P0' || flow.priority === 'P1') {
            if (!linkProtectedFlows.has(lid)) linkProtectedFlows.set(lid, []);
            linkProtectedFlows.get(lid)!.push(`${flow.id} (${flow.priority})`);
          }
          const u = lk.effectiveCapacityMbps > 0 ? newLoad / lk.effectiveCapacityMbps : 1;
          pathLat += computeEffectiveLatency(lk.baseLatencyMs, u);
        }

        flowPaths.push({
          pathNodes: cand.nodes,
          pathLinkIds: cand.linkIds,
          allocatedMbps: take,
          latencyMs: Math.round(pathLat * 10) / 10,
          usesSatellite: false,
        });
        remaining -= take;
      }

      // Step 2: If P0 or P1 still needs capacity, activate Dormant LEO Satellite Emergency Fallback!
      if (remaining > 0.5 && meta.canUseSatellite) {
        const satCandidates = findCandidatePaths(
          flow.source,
          flow.target,
          nodesMap,
          links,
          true,
          linkLoads,
          true,
          3
        ).filter((c) => c.usesSatellite);

        for (const cand of satCandidates) {
          if (remaining <= 0.5) break;
          let bottleneckHeadroom = Infinity;
          for (const lid of cand.linkIds) {
            const lk = linksMap.get(lid)!;
            const capFactor = lk.isSatellite ? SATELLITE_CAP : CASCADE_GUARD_CAP;
            const headroom = Math.max(
              0,
              lk.effectiveCapacityMbps * capFactor - (linkLoads.get(lid) ?? 0)
            );
            bottleneckHeadroom = Math.min(bottleneckHeadroom, headroom);
          }
          if (bottleneckHeadroom < 5) continue;

          const take = Math.min(remaining, Math.floor(bottleneckHeadroom));
          let pathLat = 0;
          for (const lid of cand.linkIds) {
            const newLoad = (linkLoads.get(lid) ?? 0) + take;
            linkLoads.set(lid, newLoad);
            const lk = linksMap.get(lid)!;
            if (lk.isSatellite) lk.activeSatellite = true;
            if (!lk.carryingPriorities.includes(flow.priority)) {
              lk.carryingPriorities.push(flow.priority);
            }
            const u = lk.effectiveCapacityMbps > 0 ? newLoad / lk.effectiveCapacityMbps : 1;
            pathLat += computeEffectiveLatency(lk.baseLatencyMs, u);
          }

          flowPaths.push({
            pathNodes: cand.nodes,
            pathLinkIds: cand.linkIds,
            allocatedMbps: take,
            latencyMs: Math.round(pathLat * 10) / 10,
            usesSatellite: true,
          });
          remaining -= take;
        }
      }

      // Step 3: Tier-3 Last Resort — BLE Mesh SOS Beacon Mode (only for P0 when Fiber & Satellite both failed)
      let sosBeaconMode = false;
      if (flow.priority === 'P0' && flowPaths.length === 0) {
        const bleCandidates = findCandidatePaths(
          flow.source,
          flow.target,
          nodesMap,
          links,
          false,
          linkLoads,
          false,
          2,
          true
        ).filter((c) => c.usesBleMesh);

        const blePath = bleCandidates[0];
        if (blePath) {
          sosBeaconMode = true;
          const beaconMbps = 1; // Compressed 64 kbps GPS + triage SOS beacon + BLE protocol framing
          let pathLat = 0;
          for (const lid of blePath.linkIds) {
            const newLoad = (linkLoads.get(lid) ?? 0) + beaconMbps;
            linkLoads.set(lid, newLoad);
            const lk = linksMap.get(lid)!;
            if (lk.isBleMesh) lk.activeBleMesh = true;
            if (!lk.carryingPriorities.includes(flow.priority)) {
              lk.carryingPriorities.push(flow.priority);
            }
            pathLat += lk.baseLatencyMs;
          }
          flowPaths.push({
            pathNodes: blePath.nodes,
            pathLinkIds: blePath.linkIds,
            allocatedMbps: beaconMbps,
            latencyMs: Math.round(pathLat * 10) / 10,
            usesSatellite: false,
            usesBleMesh: true,
          });
          remaining = Math.max(0, flow.demandMbps - beaconMbps);
        }
      }

      const delivered = flow.demandMbps - remaining;
      const ratio = flow.demandMbps > 0 ? delivered / flow.demandMbps : 1;
      const weightedLat =
        delivered > 0
          ? Math.round(
              (flowPaths.reduce((s, p) => s + p.latencyMs * p.allocatedMbps, 0) / delivered) * 10
            ) / 10
          : 0;

      const usesSat = flowPaths.some((p) => p.usesSatellite);
      // Emergency satellite mode relaxes latency SLA slightly because connectivity > 45ms during fiber blackout
      const effectiveSlaLimit = usesSat ? Math.max(flow.maxLatencyMs, 115) : flow.maxLatencyMs;
      const slaMet = sosBeaconMode
        ? true
        : ratio >= meta.minAcceptableRatio && (delivered === 0 ? false : weightedLat <= effectiveSlaLimit);

      const prevAlloc = prevState.allocations[flow.id];
      const prevKey = prevAlloc ? getPathKey(prevAlloc.paths) : '';
      const currKey = getPathKey(flowPaths);
      const rerouted = Boolean(prevKey && currKey && prevKey !== currKey);

      let deprioritizedReason: string | undefined;
      if (sosBeaconMode) {
        deprioritizedReason =
          'Fiber & LEO satellite offline. Compressed emergency flow to 64 kbps GPS + triage SOS beacon over BLE Mesh.';
      } else if (remaining > 1) {
        const shedPct = Math.round((remaining / flow.demandMbps) * 100);
        // Find saturated bottleneck links that prevented full delivery
        const guardedLinks = links
          .filter((l) => {
            if (l.isSatellite || l.isBleMesh || l.effectiveCapacityMbps <= 0) return false;
            const load = linkLoads.get(l.id) ?? 0;
            return load / l.effectiveCapacityMbps >= CASCADE_GUARD_CAP - 0.06;
          })
          .slice(0, 2);

        const protectedNames = Array.from(
          new Set(guardedLinks.flatMap((l) => linkProtectedFlows.get(l.id) ?? []))
        ).slice(0, 2);

        if (guardedLinks.length > 0) {
          deprioritizedReason = `Throttled ${Math.round(remaining)} Mbps (-${shedPct}%) to hold ${guardedLinks
            .map((l) => l.id)
            .join(', ')} below ${Math.round(CASCADE_GUARD_CAP * 100)}% Cascade Guard${
            protectedNames.length > 0 ? ` and protect ${protectedNames.join(', ')}` : ''
          }.`;
        } else {
          deprioritizedReason = `Shed ${Math.round(remaining)} Mbps (-${shedPct}%) due to severed terrestrial links along all candidate paths.`;
        }
      }

      const status = sosBeaconMode
        ? 'degraded'
        : delivered === 0
          ? 'disconnected'
          : remaining > 1
            ? 'throttled'
            : !slaMet
              ? 'sla_breach'
              : 'healthy';

      allocations[flow.id] = {
        flowId: flow.id,
        deliveredMbps: Math.round(delivered),
        demandMbps: flow.demandMbps,
        deliveryRatio: ratio,
        effectiveLatencyMs: weightedLat,
        slaMet,
        status,
        paths: flowPaths,
        previousPathKey: prevKey,
        rerouted,
        sosBeaconMode,
        deprioritizedReason,
      };

      // Emit Explainable Decision Cards on meaningful state transitions or recovery trigger
      const prevDelivered = prevAlloc?.deliveredMbps ?? flow.demandMbps;
      const shouldExplain =
        options?.justTriggeredRecovery ||
        rerouted ||
        (sosBeaconMode && !prevAlloc?.sosBeaconMode) ||
        (usesSat && !prevAlloc?.paths.some((p) => p.usesSatellite)) ||
        (remaining > 20 && Math.abs(delivered - prevDelivered) > 20);

      if (shouldExplain) {
        if (sosBeaconMode) {
          const hopCount = flowPaths[0]?.pathLinkIds.length ?? 0;
          newExplanations.push({
            id: `exp-${nextTick}-${flow.id}-ble`,
            tick: nextTick,
            timestamp: nowTimeString(),
            category: 'ble_mesh',
            severity: 'warning',
            title: `BLE Mesh SOS active for ${flow.id} (${flow.priority})`,
            summary: `All fiber and LEO satellite paths failed. Compressed ${flow.name} (${flow.demandMbps} Mbps media) into a 64 kbps GPS + triage SOS beacon across phone-to-phone Bluetooth relays`,
            details: [
              `Relay path (${hopCount} hops, TTL ${hopCount}/6): ${flowPaths[0]?.pathNodes.join(' → ')}`,
              `Multi-hop latency: ${weightedLat} ms (media suspended to preserve life-safety reachability)`,
            ],
            affectedFlowIds: [flow.id],
            affectedLinkIds: flowPaths.flatMap((p) => p.pathLinkIds),
          });
        } else if (usesSat) {
          newExplanations.push({
            id: `exp-${nextTick}-${flow.id}-sat`,
            tick: nextTick,
            timestamp: nowTimeString(),
            category: 'satellite',
            severity: 'warning',
            title: `LEO satellite activated for ${flow.id} (${flow.priority})`,
            summary: `Terrestrial paths to ${nodesMap.get(flow.target)?.shortName} were unavailable. Engaged satellite fallback for ${flow.name}`,
            details: [
              `Delivered: ${Math.round(delivered)}/${flow.demandMbps} Mbps (${Math.round(ratio * 100)}%)`,
              `Active Path: ${flowPaths.map((p) => p.pathNodes.join(' → ')).join(' + ')}`,
              `Latency: ${weightedLat} ms (Emergency Satellite Override)`,
            ],
            affectedFlowIds: [flow.id],
            affectedLinkIds: flowPaths.flatMap((p) => p.pathLinkIds),
          });
        } else if (rerouted || (options?.justTriggeredRecovery && (flow.priority === 'P0' || flow.priority === 'P1'))) {
          const splitNote =
            flowPaths.length > 1
              ? `Split across ${flowPaths.length} disjoint paths (Multi-Path ECMP).`
              : `Single protected path selected via CSPF.`;
          newExplanations.push({
            id: `exp-${nextTick}-${flow.id}-reroute`,
            tick: nextTick,
            timestamp: nowTimeString(),
            category: 'reroute',
            severity: 'success',
            title: `Rerouted ${flow.id} (${flow.priority})`,
            summary: `${splitNote} Delivered ${Math.round(delivered)}/${flow.demandMbps} Mbps at ${weightedLat} ms (SLA ≤ ${flow.maxLatencyMs} ms)`,
            details: flowPaths.map(
              (p, idx) =>
                `Path ${idx + 1}: ${p.pathNodes.join(' → ')} (${p.allocatedMbps} Mbps, ${p.latencyMs} ms)`
            ),
            affectedFlowIds: [flow.id],
            affectedLinkIds: flowPaths.flatMap((p) => p.pathLinkIds),
          });
        } else if (deprioritizedReason && remaining > 20) {
          newExplanations.push({
            id: `exp-${nextTick}-${flow.id}-shed`,
            tick: nextTick,
            timestamp: nowTimeString(),
            category: 'shed',
            severity: 'info',
            title: `Deprioritized ${flow.id} (${flow.priority})`,
            summary: deprioritizedReason,
            details: [
              `Allocated: ${Math.round(delivered)} Mbps of ${flow.demandMbps} Mbps requested`,
              `Cascade Guard prevented neighboring links from crossing 100% thermal trip threshold.`,
            ],
            affectedFlowIds: [flow.id],
            affectedLinkIds: flowPaths.flatMap((p) => p.pathLinkIds),
          });
        }
      }
    }

    // Finalize link telemetry
    for (const link of links) {
      const load = linkLoads.get(link.id) ?? 0;
      link.usedMbps = Math.round(load);
      link.utilization =
        link.effectiveCapacityMbps > 0 ? load / link.effectiveCapacityMbps : 0;
      link.effectiveLatencyMs =
        link.effectiveCapacityMbps > 0
          ? computeEffectiveLatency(link.baseLatencyMs, link.utilization)
          : 0;
    }
  }

  // CASCADING FAILURE PHYSICS (Req 07):
  // If any link stays above 100% utilization, thermal/buffer stress rises until it TRIPS!
  for (const link of links) {
    if (link.manuallyCut || link.cascadedOut || link.effectiveCapacityMbps <= 0) {
      continue;
    }
    if (link.utilization > 1.0) {
      const stressGain = Math.min(48, (link.utilization - 1.0) * 95 + 22);
      link.overloadStress = Math.min(100, Math.round(link.overloadStress + stressGain));
      if (link.overloadStress >= 100) {
        link.cascadedOut = true;
        link.effectiveCapacityMbps = 0;
        newExplanations.push({
          id: `exp-${nextTick}-${link.id}-cascade`,
          tick: nextTick,
          timestamp: nowTimeString(),
          category: 'cascade_trip',
          severity: 'critical',
            title: `Cascading trip on ${link.id} (${link.label})`,
            summary: `Sustained ${Math.round(link.utilization * 100)}% load (${link.usedMbps} of ${Math.round(link.baseCapacityMbps * link.bandwidthMultiplier)} Mbps) tripped ${link.id} offline`,
            details: [
              `Rerouted traffic spills onto adjacent links, increasing overload risk`,
            ],
          affectedFlowIds: [],
          affectedLinkIds: [link.id],
        });
      }
    } else if (link.utilization <= 0.94 && link.overloadStress > 0) {
      link.overloadStress = Math.max(0, link.overloadStress - 18);
    }
  }

  // Compute aggregated KPIs
  const computeTimeMs = Math.max(
    4,
    Math.round((performance.now() - startTime) * 10 + (strategy === 'autonomous' ? 12 : 0))
  );

  const metrics = computeMetrics(flows, allocations, links, computeTimeMs);

  const mergedExplanations =
    newExplanations.length > 0
      ? [...newExplanations, ...prevState.explanations].slice(0, 40)
      : prevState.explanations;

  return {
    strategy,
    tick: nextTick,
    nodes,
    links,
    allocations,
    metrics,
    explanations: mergedExplanations,
    pendingAutonomousRecovery: Boolean(options?.freezeAutonomous),
  };
}

function computeMetrics(
  flows: ServiceFlow[],
  allocations: Record<string, FlowAllocationResult>,
  links: NetworkLink[],
  recoveryTimeMs: number
): SimulationMetrics {
  const byPriority = {} as SimulationMetrics['byPriority'];
  for (const tier of PRIORITY_ORDER) {
    byPriority[tier] = {
      demandMbps: 0,
      deliveredMbps: 0,
      survivalPct: 100,
      avgLatencyMs: 0,
    };
  }

  let totalDemand = 0;
  let totalDelivered = 0;
  let critDemand = 0;
  let critDelivered = 0;
  let disconnectedCount = 0;
  let slaBreachCount = 0;

  const latSums: Record<PriorityTier, { sum: number; count: number }> = {
    P0: { sum: 0, count: 0 },
    P1: { sum: 0, count: 0 },
    P2: { sum: 0, count: 0 },
    P3: { sum: 0, count: 0 },
  };
  let allLatSum = 0;
  let allLatCount = 0;

  for (const flow of flows) {
    const alloc = allocations[flow.id];
    const delivered = alloc?.deliveredMbps ?? 0;
    const lat = alloc?.effectiveLatencyMs ?? 0;

    totalDemand += flow.demandMbps;
    totalDelivered += delivered;

    if (flow.priority === 'P0' || flow.priority === 'P1') {
      critDemand += flow.demandMbps;
      critDelivered += delivered;
    }

    byPriority[flow.priority].demandMbps += flow.demandMbps;
    byPriority[flow.priority].deliveredMbps += delivered;

    if (delivered > 0) {
      latSums[flow.priority].sum += lat;
      latSums[flow.priority].count += 1;
      allLatSum += lat;
      allLatCount += 1;
    }

    if (alloc?.status === 'disconnected') disconnectedCount++;
    if (alloc?.status === 'sla_breach' || alloc?.status === 'disconnected') slaBreachCount++;
  }

  for (const tier of PRIORITY_ORDER) {
    const d = byPriority[tier].demandMbps;
    byPriority[tier].survivalPct =
      d > 0 ? Math.round((byPriority[tier].deliveredMbps / d) * 1000) / 10 : 100;
    byPriority[tier].avgLatencyMs =
      latSums[tier].count > 0
        ? Math.round((latSums[tier].sum / latSums[tier].count) * 10) / 10
        : 0;
  }

  const cascadingFailuresCount = links.filter((l) => l.cascadedOut).length;
  const activeSatelliteLinks = links.filter((l) => l.isSatellite && l.activeSatellite).length;
  const activeBleLinks = links.filter((l) => l.isBleMesh && l.activeBleMesh).length;
  const sosBeaconCount = Object.values(allocations).filter((a) => a.sosBeaconMode).length;

  return {
    criticalSurvivalPct:
      critDemand > 0 ? Math.round((critDelivered / critDemand) * 1000) / 10 : 100,
    p0SurvivalPct: byPriority.P0.survivalPct,
    overallDeliveryPct:
      totalDemand > 0 ? Math.round((totalDelivered / totalDemand) * 1000) / 10 : 100,
    avgP0LatencyMs: byPriority.P0.avgLatencyMs,
    avgOverallLatencyMs:
      allLatCount > 0 ? Math.round((allLatSum / allLatCount) * 10) / 10 : 0,
    disconnectedCount,
    slaBreachCount,
    cascadingFailuresCount,
    activeSatelliteLinks,
    activeBleLinks,
    sosBeaconCount,
    recoveryTimeMs,
    byPriority,
  };
}

export function createInitialWorldState(
  strategy: RoutingStrategy,
  nodes: NetworkNode[],
  links: NetworkLink[],
  flows: ServiceFlow[]
): NetworkWorldState {
  const emptyState: NetworkWorldState = {
    strategy,
    tick: 0,
    nodes,
    links,
    allocations: {},
    metrics: {
      criticalSurvivalPct: 100,
      p0SurvivalPct: 100,
      overallDeliveryPct: 100,
      avgP0LatencyMs: 0,
      avgOverallLatencyMs: 0,
      disconnectedCount: 0,
      slaBreachCount: 0,
      cascadingFailuresCount: 0,
      activeSatelliteLinks: 0,
      activeBleLinks: 0,
      sosBeaconCount: 0,
      recoveryTimeMs: 0,
      byPriority: {
        P0: { demandMbps: 0, deliveredMbps: 0, survivalPct: 100, avgLatencyMs: 0 },
        P1: { demandMbps: 0, deliveredMbps: 0, survivalPct: 100, avgLatencyMs: 0 },
        P2: { demandMbps: 0, deliveredMbps: 0, survivalPct: 100, avgLatencyMs: 0 },
        P3: { demandMbps: 0, deliveredMbps: 0, survivalPct: 100, avgLatencyMs: 0 },
      },
    },
    explanations: [],
    pendingAutonomousRecovery: false,
  };

  // Run one initial steady-state tick without noisy startup logs
  const solved = stepSimulation(emptyState, flows);
  return {
    ...solved,
    explanations: [
      {
        id: 'init-0',
        tick: 1,
        timestamp: nowTimeString(),
        category: 'reroute',
        severity: 'info',
        title:
          strategy === 'autonomous'
            ? 'Autonomous controller ready'
            : 'Baseline OSPF active',
        summary:
          strategy === 'autonomous'
            ? 'Cascade Guard (88% cap), priority preemption (P0–P3), multi-path splitting, and LEO satellite standby are armed'
            : 'Routes all traffic along shortest hop count without priority or overload limits',
        details: [],
        affectedFlowIds: [],
        affectedLinkIds: [],
      },
    ],
  };
}
