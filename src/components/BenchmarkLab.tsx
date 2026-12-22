import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Dices, Play } from 'lucide-react';
import { runSeededBenchmark } from '../engine/benchmark';
import { ServiceFlow } from '../engine/types';

interface BenchmarkLabProps {
  flows: ServiceFlow[];
}

export const BenchmarkLab: React.FC<BenchmarkLabProps> = ({ flows }) => {
  const [seedInput, setSeedInput] = useState('JURY-2026');
  const [numRuns, setNumRuns] = useState(30);
  const [activeSeed, setActiveSeed] = useState('JURY-2026');
  const [activeRuns, setActiveRuns] = useState(30);

  const summary = useMemo(
    () => runSeededBenchmark(activeSeed, activeRuns, flows),
    [activeSeed, activeRuns, flows]
  );

  const chartData = [
    {
      metric: 'Critical survival (%)',
      Baseline: summary.avgBaselineCriticalPct,
      AutoNet: summary.avgAutonomousCriticalPct,
    },
    {
      metric: 'Overall delivery (%)',
      Baseline: summary.avgBaselineOverallPct,
      AutoNet: summary.avgAutonomousOverallPct,
    },
  ];

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSeed(seedInput.trim() || 'JURY-2026');
    setActiveRuns(numRuns);
  };

  const handleRandomSeed = () => {
    const next = `SEED-${Math.floor(1000 + Math.random() * 9000)}`;
    setSeedInput(next);
    setActiveSeed(next);
    setActiveRuns(numRuns);
  };

  const cascadeReductionPct =
    summary.totalBaselineCascades > 0
      ? Math.round(
          ((summary.totalBaselineCascades - summary.totalAutonomousCascades) /
            summary.totalBaselineCascades) *
            100
        )
      : 100;

  return (
    <div className="space-y-4">
      {/* Seeded controls */}
      <form
        onSubmit={handleRun}
        className="rounded-xl border border-white/10 bg-[#111111] p-5 flex flex-wrap items-end justify-between gap-4"
      >
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs text-[#a3a3a3] mb-1.5">Scenario seed</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="JURY-2026"
                className="h-9 bg-black border border-white/15 rounded-lg px-3 text-sm font-mono text-white focus:outline-none focus:border-white w-44"
              />
              <button
                type="button"
                onClick={handleRandomSeed}
                title="Generate random seed"
                className="btn-press btn-dark-depth h-9 w-9 flex items-center justify-center rounded-lg bg-[#1c1c1c] hover:bg-[#262626] border border-white/10 text-[#a3a3a3] hover:text-white cursor-pointer"
              >
                <Dices size={16} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#a3a3a3] mb-1.5">Scenarios</label>
            <select
              value={numRuns}
              onChange={(e) => setNumRuns(Number(e.target.value))}
              className="h-9 bg-black border border-white/15 rounded-lg px-3 text-sm font-mono text-white cursor-pointer focus:outline-none focus:border-white"
            >
              <option value={15} className="bg-[#111111]">15 runs</option>
              <option value={30} className="bg-[#111111]">30 runs</option>
              <option value={50} className="bg-[#111111]">50 runs</option>
            </select>
          </div>

          <button
            type="submit"
            className="btn-press h-9 flex items-center gap-2 px-4 rounded-lg bg-white hover:bg-[#e5e5e5] text-black font-medium text-xs cursor-pointer"
          >
            <Play size={16} strokeWidth={1.5} />
            <span>Run benchmark</span>
          </button>
        </div>

        <div className="text-xs text-[#737373]">
          Repeatable PRNG (<span className="font-mono text-white">{activeSeed}</span>) testing
          identical cuts, congestion spikes, and node outages on both solvers
        </div>
      </form>

      {/* Compact stat row — numbers only */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#111111] p-5">
          <div className="text-xs text-[#a3a3a3]">Avg critical survival (P0/P1)</div>
          <div className="mt-2 text-[28px] font-medium font-mono tabular-nums text-white leading-none">
            {summary.avgAutonomousCriticalPct}%
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {summary.avgBaselineCriticalPct}% in baseline
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-5">
          <div className="text-xs text-[#a3a3a3]">Cascading failures triggered</div>
          <div className="mt-2 text-[28px] font-medium font-mono tabular-nums text-white leading-none">
            {summary.totalAutonomousCascades}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#a3a3a3]">
            {cascadeReductionPct}% fewer vs {summary.totalBaselineCascades} baseline
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-5">
          <div className="text-xs text-[#a3a3a3]">Avg P0 latency</div>
          <div className="mt-2 text-[28px] font-medium font-mono tabular-nums text-white leading-none">
            {summary.avgAutonomousP0LatencyMs} ms
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {summary.avgBaselineP0LatencyMs} ms in baseline
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111111] p-5">
          <div className="text-xs text-[#a3a3a3]">Avg solver recovery</div>
          <div className="mt-2 text-[28px] font-medium font-mono tabular-nums text-white leading-none">
            {summary.avgAutonomousRecoveryMs} ms
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#737373]">
            {summary.numRuns} seeded runs
          </div>
        </div>
      </div>

      {/* Asymmetric layout: main chart (7 cols) + audit table (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#111111] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-white">
              Average resilience vs baseline OSPF
            </h2>
            <span className="text-xs font-mono text-[#737373]">Seed {summary.seed}</span>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis
                  dataKey="metric"
                  stroke="#737373"
                  fontSize={12}
                  tickLine={false}
                  axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#737373"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  contentStyle={{
                    backgroundColor: '#000000',
                    borderColor: 'rgba(255,255,255,0.18)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#ffffff',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#a3a3a3' }} />
                <Bar dataKey="Baseline" name="Baseline (OSPF)" fill="#404040" radius={[4, 4, 0, 0]} />
                <Bar dataKey="AutoNet" name="AutoNet" fill="#ffffff" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#111111] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-white">Scenario audit</h2>
            <span className="text-xs font-mono tabular-nums text-[#737373]">
              {summary.numRuns} runs
            </span>
          </div>
          <div className="overflow-y-auto max-h-[300px] pr-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#111111] text-[#737373] border-b border-white/10">
                <tr>
                  <th className="py-2 pr-2 font-medium">#</th>
                  <th className="py-2 px-2 font-medium">Failure events</th>
                  <th className="py-2 px-2 font-medium text-right">Base</th>
                  <th className="py-2 px-2 font-medium text-right">AI</th>
                  <th className="py-2 pl-2 font-medium text-right">Trips</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                {summary.runs.map((run) => (
                  <tr
                    key={run.runIndex}
                    className="hover:bg-[#1c1c1c] transition-colors duration-150"
                  >
                    <td className="py-2 pr-2 text-[#666666]">{run.runIndex}</td>
                    <td className="py-2 px-2 font-sans text-[#a3a3a3]">
                      {run.eventsDescription}
                    </td>
                    <td className="py-2 px-2 text-right text-[#737373]">
                      {run.baselineCriticalPct}%
                    </td>
                    <td className="py-2 px-2 text-right text-white font-medium">
                      {run.autonomousCriticalPct}%
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <span
                        className={
                          run.baselineCascades > 0 ? 'text-white font-medium' : 'text-[#666666]'
                        }
                      >
                        {run.baselineCascades}
                      </span>
                      <span className="text-[#666666] mx-1">→</span>
                      <span className="text-[#a3a3a3]">{run.autonomousCascades}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
