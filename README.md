# AutoNet — Autonomous Internet Outage Survival & Network Intelligence Simulator

An interactive, software-only network resilience simulator built for **Problem Statement 8**. AutoNet models how critical internet services survive link cuts, router outages, bandwidth degradation, congestion spikes, and cascading failures—comparing standard shortest-path routing (**Baseline OSPF**) against an autonomous intelligence engine (**Priority-Preemptive CSPF + Multi-Path Flow Splitting + Cascade Guard + LEO Satellite Fallback**) with deterministic plain-English explanations.

## Features

- **14-Node, 24-Link Regional Topology** with Core Routers, Regional Gateways, Hospital/108 Hub, National Grid Data Center, Metro Districts, dormant **LEO Emergency Satellite**, and **BLE Mesh** emergency relays.
- **4 Service Priority Classes (`P0`–`P3`)** with distinct bandwidth and latency SLAs (`P0 Emergency`, `P1 Essential`, `P2 Standard`, `P3 Bulk`).
- **Interactive Sabotage & Failure Injection**: Cut fiber links, take routers offline, throttle link bandwidth (`10%–100%`), inject external congestion (`+Mbps`), and edit service priorities live while running.
- **Cascading Failure Physics**: Links track overload stress when utilization exceeds `100%` and trip offline, demonstrating domino-effect blackouts in Baseline mode vs. **Cascade Guard (`88%` cap)** protection in Autonomous mode.
- **Twin Comparison Mode**: Side-by-side live view of **AutoNet (Autonomous)** vs. **Baseline (OSPF)** reacting to the exact same failures simultaneously.
- **Staged Judge Demo Workflow**: Toggle `Auto-Heal: STAGED` to sever a link, observe affected services in red, and click **`⚡ Trigger Autonomous Reroute`** to watch critical services recover in milliseconds.
- **Deterministic Explainable AI Decision Log**: Plain-English audit cards detailing every reroute, multi-path split, satellite activation, and deprioritization trade-off.
- **Repeatable Seeded Benchmark Lab**: Enter any seed (e.g., `JURY-2026`) to run 15–50 identical randomized disaster scenarios comparing average resilience metrics against Baseline.

## Quick Start

```bash
npm install
npm run dev
```

Run unit tests and production build:

```bash
npm test
npm run build
```
