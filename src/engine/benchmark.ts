import { createSeededRng, pickRandom } from './prng';
import { createInitialLinks, createInitialNodes } from './topology';
import { createInitialWorldState, stepSimulation } from './solver';
import { BenchmarkRunComparison, BenchmarkSummary, ServiceFlow } from './types';

/**
 * Repeatable Seeded Failure Scenario Runner (Requirement 08)
 * Executes N randomized multi-failure disaster scenarios using a deterministic PRNG
 * and compares Baseline (OSPF) vs Autonomous Intelligence (AutoNet) under identical conditions.
 */
export function runSeededBenchmark(
  seed: string,
  numRuns: number,
  flows: ServiceFlow[]
): BenchmarkSummary {
  const rng = createSeededRng(seed);
  const runs: BenchmarkRunComparison[] = [];

  const terrestrialLinkIds = createInitialLinks()
    .filter((l) => !l.isSatellite && !l.isBleMesh)
    .map((l) => l.id);
  const routerNodeIds = ['core-west', 'core-north', 'core-east', 'gw-north', 'gw-south', 'gw-coastal'];

  for (let i = 1; i <= numRuns; i++) {
    const baseNodes = createInitialNodes();
    const baseLinks = createInitialLinks();
    const events: string[] = [];

    // 1. Always sever 1 or 2 terrestrial links (biasing toward high-impact backbone links)
    const cutCount = rng() > 0.45 ? 2 : 1;
    const cutIds = new Set<string>();
    for (let c = 0; c < cutCount; c++) {
      const picked = pickRandom(rng, terrestrialLinkIds);
      cutIds.add(picked);
    }
    for (const cid of cutIds) {
      const lk = baseLinks.find((l) => l.id === cid);
      if (lk) {
        lk.manuallyCut = true;
        events.push(`Cut ${lk.id}`);
      }
    }

    // 2. Degrade bandwidth on 1-2 surviving links (30%–65% remaining)
    const degradedLinkId = pickRandom(rng, terrestrialLinkIds);
    const degradedLink = baseLinks.find((l) => l.id === degradedLinkId);
    if (degradedLink && !degradedLink.manuallyCut) {
      const mult = Math.round((0.3 + rng() * 0.35) * 100) / 100;
      degradedLink.bandwidthMultiplier = mult;
      events.push(`${degradedLink.id} @ ${Math.round(mult * 100)}% BW`);
    }

    // 3. Inject external congestion spike on a random link
    const congestedLinkId = pickRandom(rng, terrestrialLinkIds);
    const congestedLink = baseLinks.find((l) => l.id === congestedLinkId);
    if (congestedLink && !congestedLink.manuallyCut) {
      const spike = Math.round(150 + rng() * 220);
      congestedLink.externalCongestionMbps = spike;
      events.push(`+${spike}M load on ${congestedLink.id}`);
    }

    // 4. 35% chance of a core/gateway router outage
    if (rng() < 0.35) {
      const failedNodeId = pickRandom(rng, routerNodeIds);
      const node = baseNodes.find((n) => n.id === failedNodeId);
      if (node) {
        node.offline = true;
        events.push(`${node.shortName} offline`);
      }
    }

    // Run both Baseline and Autonomous for 7 ticks so cascading failures fully propagate
    let baseWorld = createInitialWorldState(
      'baseline',
      baseNodes.map((n) => ({ ...n })),
      baseLinks.map((l) => ({ ...l })),
      flows
    );
    let autoWorld = createInitialWorldState(
      'autonomous',
      baseNodes.map((n) => ({ ...n })),
      baseLinks.map((l) => ({ ...l })),
      flows
    );

    for (let t = 0; t < 7; t++) {
      baseWorld = stepSimulation(baseWorld, flows);
      autoWorld = stepSimulation(autoWorld, flows);
    }

    runs.push({
      runIndex: i,
      eventsDescription: events.join(' · '),
      baselineCriticalPct: baseWorld.metrics.criticalSurvivalPct,
      autonomousCriticalPct: autoWorld.metrics.criticalSurvivalPct,
      baselineOverallPct: baseWorld.metrics.overallDeliveryPct,
      autonomousOverallPct: autoWorld.metrics.overallDeliveryPct,
      baselineCascades: baseWorld.metrics.cascadingFailuresCount,
      autonomousCascades: autoWorld.metrics.cascadingFailuresCount,
      baselineP0LatencyMs: baseWorld.metrics.avgP0LatencyMs,
      autonomousP0LatencyMs: autoWorld.metrics.avgP0LatencyMs,
      autonomousRecoveryMs: autoWorld.metrics.recoveryTimeMs,
    });
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0;

  return {
    seed,
    numRuns,
    runs,
    avgBaselineCriticalPct: avg(runs.map((r) => r.baselineCriticalPct)),
    avgAutonomousCriticalPct: avg(runs.map((r) => r.autonomousCriticalPct)),
    avgBaselineOverallPct: avg(runs.map((r) => r.baselineOverallPct)),
    avgAutonomousOverallPct: avg(runs.map((r) => r.autonomousOverallPct)),
    totalBaselineCascades: runs.reduce((s, r) => s + r.baselineCascades, 0),
    totalAutonomousCascades: runs.reduce((s, r) => s + r.autonomousCascades, 0),
    avgBaselineP0LatencyMs: avg(runs.filter((r) => r.baselineP0LatencyMs > 0).map((r) => r.baselineP0LatencyMs)),
    avgAutonomousP0LatencyMs: avg(runs.filter((r) => r.autonomousP0LatencyMs > 0).map((r) => r.autonomousP0LatencyMs)),
    avgAutonomousRecoveryMs: avg(runs.map((r) => r.autonomousRecoveryMs)),
  };
}
