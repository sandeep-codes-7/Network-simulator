import { describe, expect, it } from 'vitest';
import { createInitialFlows, createInitialLinks, createInitialNodes, DISASTER_PRESETS } from './topology';
import { createInitialWorldState, stepSimulation } from './solver';
import { runSeededBenchmark } from './benchmark';

describe('AutoNet Simulation Engine', () => {
  it('delivers 100% of P0 and P1 traffic under normal conditions', () => {
    const flows = createInitialFlows();
    const world = createInitialWorldState('autonomous', createInitialNodes(), createInitialLinks(), flows);
    expect(world.metrics.p0SurvivalPct).toBe(100);
    expect(world.metrics.criticalSurvivalPct).toBe(100);
    expect(world.metrics.cascadingFailuresCount).toBe(0);
  });

  it('prevents cascading failures and outperforms Baseline on Cascading Storm preset', () => {
    const flows = createInitialFlows();
    const storm = DISASTER_PRESETS.find((p) => p.id === 'cascading-storm')!;
    const { nodes, links } = storm.apply(createInitialNodes(), createInitialLinks());

    let base = createInitialWorldState(
      'baseline',
      nodes.map((n) => ({ ...n })),
      links.map((l) => ({ ...l })),
      flows
    );
    let auto = createInitialWorldState(
      'autonomous',
      nodes.map((n) => ({ ...n })),
      links.map((l) => ({ ...l })),
      flows
    );

    for (let i = 0; i < 8; i++) {
      base = stepSimulation(base, flows);
      auto = stepSimulation(auto, flows);
    }

    expect(auto.metrics.cascadingFailuresCount).toBe(0);
    expect(base.metrics.cascadingFailuresCount).toBeGreaterThan(0);
    expect(auto.metrics.criticalSurvivalPct).toBeGreaterThan(base.metrics.criticalSurvivalPct);
  });

  it('activates LEO Satellite fallback when terrestrial links to Hospital are severed', () => {
    const flows = createInitialFlows();
    const eq = DISASTER_PRESETS.find((p) => p.id === 'earthquake-sat')!;
    const { nodes, links } = eq.apply(createInitialNodes(), createInitialLinks());

    let auto = createInitialWorldState('autonomous', nodes, links, flows);
    auto = stepSimulation(auto, flows, { justTriggeredRecovery: true });

    expect(auto.metrics.activeSatelliteLinks).toBeGreaterThan(0);
    expect(auto.allocations['F1'].deliveredMbps).toBeGreaterThan(0);
    expect(auto.explanations.some((e) => e.category === 'satellite')).toBe(true);
  });

  it('activates BLE Mesh SOS beacons when all fiber and LEO satellite links fail', () => {
    const flows = createInitialFlows();
    const blackout = DISASTER_PRESETS.find((p) => p.id === 'total-blackout-ble')!;
    const { nodes, links } = blackout.apply(createInitialNodes(), createInitialLinks());

    let base = createInitialWorldState(
      'baseline',
      nodes.map((n) => ({ ...n })),
      links.map((l) => ({ ...l })),
      flows
    );
    let auto = createInitialWorldState(
      'autonomous',
      nodes.map((n) => ({ ...n })),
      links.map((l) => ({ ...l })),
      flows
    );
    auto = stepSimulation(auto, flows, { justTriggeredRecovery: true });
    base = stepSimulation(base, flows);

    expect(base.metrics.p0SurvivalPct).toBe(0);
    expect(auto.metrics.activeBleLinks).toBeGreaterThan(0);
    expect(auto.metrics.sosBeaconCount).toBe(2);
    expect(auto.allocations['F1'].sosBeaconMode).toBe(true);
    expect(auto.explanations.some((e) => e.category === 'ble_mesh')).toBe(true);
  });

  it('produces identical repeatable benchmark results for the same seed', () => {
    const flows = createInitialFlows();
    const r1 = runSeededBenchmark('JURY-2026', 10, flows);
    const r2 = runSeededBenchmark('JURY-2026', 10, flows);

    expect(r1.avgAutonomousCriticalPct).toBe(r2.avgAutonomousCriticalPct);
    expect(r1.avgBaselineCriticalPct).toBe(r2.avgBaselineCriticalPct);
    expect(r1.totalBaselineCascades).toBe(r2.totalBaselineCascades);
    expect(r1.avgAutonomousCriticalPct).toBeGreaterThanOrEqual(r1.avgBaselineCriticalPct);
  });
});
