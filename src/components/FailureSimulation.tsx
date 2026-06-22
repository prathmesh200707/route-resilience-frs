import React, { useMemo, useState } from 'react';
import { useGraph } from '../context/GraphContext';
import {
  betweennessCentrality,
  connectivityScore,
  shortestPath,
  GraphData,
} from '../utils/graphUtils';
import {
  Zap,
  Play,
  RotateCcw,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Network,
} from 'lucide-react';

function SimResultCard({ label, value, delta, unit }: { label: string; value: number | string; delta?: number; unit?: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-1">
      <p className="text-xs text-slate-400 font-medium">{label}</p>
      <div className="flex items-baseline gap-2">
        <p className="text-2xl font-bold text-white font-mono">
          {value}{unit || ''}
        </p>
        {delta !== undefined && delta !== 0 && (
          <span className={`text-sm font-mono font-bold ${delta < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
            {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
}

export default function FailureSimulation() {
  const { graphData, simulationResults, setSimulationResults } = useGraph();
  const [selectedNodes, setSelectedNodes] = useState<Set<string>>(new Set());
  const [isRunning, setIsRunning] = useState(false);
  const [simulationMode, setSimulationMode] = useState<'critical' | 'custom' | 'flood'>('critical');
  const [floodRadius, setFloodRadius] = useState(50);

  const analysis = useMemo(() => {
    if (!graphData || graphData.nodes.length === 0) return null;
    const centrality = betweennessCentrality(graphData);
    const conn = connectivityScore(graphData);
    return { centrality, conn };
  }, [graphData]);

  const criticalNodes = useMemo(() => {
    if (!analysis || !graphData) return [];
    const risk = graphData.nodes
      .map(n => ({ node: n, betweenness: analysis.centrality.get(n.id) || 0 }))
      .sort((a, b) => b.betweenness - a.betweenness);
    return risk.slice(0, Math.min(5, risk.length)).map(r => r.node.id);
  }, [analysis, graphData]);

  const runSimulation = () => {
    if (!graphData || !analysis) return;
    setIsRunning(true);

    let nodesToRemove: Set<string>;

    if (simulationMode === 'critical') {
      nodesToRemove = new Set(criticalNodes.slice(0, 3));
    } else if (simulationMode === 'custom') {
      nodesToRemove = new Set(selectedNodes);
    } else {
      // flood mode — remove nodes within radius of center
      const cx = graphData.nodes.reduce((s, n) => s + n.x, 0) / graphData.nodes.length;
      const cy = graphData.nodes.reduce((s, n) => s + n.y, 0) / graphData.nodes.length;
      nodesToRemove = new Set(
        graphData.nodes
          .filter(n => Math.hypot(n.x - cx, n.y - cy) < floodRadius)
          .map(n => n.id)
      );
    }

    if (nodesToRemove.size === 0) {
      setIsRunning(false);
      return;
    }

    const payload = {
      nodes: graphData.nodes.map(n => ({ id: n.id, x: n.x, y: n.y, type: n.type, degree: n.degree })),
      edges: graphData.edges.map(e => ({ source: e.source, target: e.target, weight: e.weight })),
      removed_nodes: Array.from(nodesToRemove),
      removed_edges: []
    };

    fetch('/api/simulation/remove-road', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        return res.json();
      })
      .then(json => {
        if (!json.success || !json.data) {
          throw new Error(json.error || 'Simulation request failed');
        }
        const data = json.data;

        // Compute affected paths locally for surviving nodes
        const reducedGraph: GraphData = {
          nodes: graphData.nodes.filter(n => !nodesToRemove.has(n.id)),
          edges: graphData.edges.filter(e => !nodesToRemove.has(e.source) && !nodesToRemove.has(e.target)),
        };

        const survivingNodes = graphData.nodes.filter(n => !nodesToRemove.has(n.id));
        const affectedPaths: Array<{ source: string; target: string; broken: boolean }> = [];
        for (let i = 0; i < Math.min(survivingNodes.length, 10); i++) {
          for (let j = i + 1; j < Math.min(survivingNodes.length, 10); j++) {
            const origPath = shortestPath(graphData, survivingNodes[i].id, survivingNodes[j].id);
            const newPath = shortestPath(reducedGraph, survivingNodes[i].id, survivingNodes[j].id);
            affectedPaths.push({
              source: survivingNodes[i].id,
              target: survivingNodes[j].id,
              broken: !newPath,
            });
          }
        }
        affectedPaths.sort((a, b) => (a.broken === b.broken ? 0 : a.broken ? -1 : 1));

        setSimulationResults({
          removedNodes: Array.from(nodesToRemove),
          beforeConnectivity: data.before_connectivity,
          afterConnectivity: data.after_connectivity,
          delta: data.connectivity_change,
          affectedPaths: affectedPaths.slice(0, 10),
          disconnectedComponents: data.disconnected_components,
          nodeComponents: data.node_components
        });
      })
      .catch(err => {
        console.error('Simulation API call failed:', err);
        alert('Simulation API call failed: ' + (err.message || err));
      })
      .finally(() => {
        setIsRunning(false);
      });
  };

  const toggleNode = (id: string) => {
    setSelectedNodes(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const reset = () => {
    setSelectedNodes(new Set());
    setSimulationResults(null);
  };

  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] text-slate-500">
        <Zap className="h-16 w-16 mb-4 opacity-30" />
        <p className="text-sm">No graph data available</p>
        <p className="text-xs mt-1">Upload a satellite image and run segmentation first</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Baseline connectivity indicator */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-5 rounded-xl border border-slate-800 bg-slate-900/20 gap-4">
        <div>
          <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Baseline Connectivity Health</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Overall percentage of connected intersections in the network giant component</p>
        </div>
        <div className="flex items-baseline gap-1.5 shrink-0">
          <span className="text-3xl font-black text-emerald-400 font-mono">
            {analysis ? `${analysis.conn.score}%` : '—'}
          </span>
        </div>
      </div>

      {/* Mode selector */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5 space-y-5">
        <p className="text-sm font-medium text-white flex items-center gap-2">
          <Zap className="h-4 w-4 text-blue-400" />
          Failure Simulation Settings
        </p>

        {/* Radio selector buttons */}
        <div className="flex flex-col sm:flex-row gap-4">
          {([
            { id: 'critical' as const, label: 'Remove critical node(s)', desc: 'Auto-target top bottleneck junctions' },
            { id: 'custom' as const, label: 'Remove custom node(s)', desc: 'Manually select targeted nodes' },
            { id: 'flood' as const, label: 'Flood/disaster region', desc: 'Simulate wide-area physical damage' },
          ]).map(m => (
            <label
              key={m.id}
              className={`flex-1 flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all select-none ${
                simulationMode === m.id
                  ? 'border-blue-500 bg-blue-950/20'
                  : 'border-slate-800 bg-slate-900/10 hover:border-slate-850'
              }`}
            >
              <input
                type="radio"
                name="simMode"
                checked={simulationMode === m.id}
                onChange={() => { setSimulationMode(m.id); reset(); }}
                className="mt-1 accent-blue-500 shrink-0"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-white">{m.label}</span>
                <span className="text-[10px] text-slate-500 leading-normal">{m.desc}</span>
              </div>
            </label>
          ))}
        </div>

        {simulationMode === 'flood' && (
          <div className="space-y-2 pt-2">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Disaster Impact Radius (px)</span>
              <span className="font-mono text-blue-400">{floodRadius}</span>
            </div>
            <input
              type="range"
              min="20"
              max="200"
              value={floodRadius}
              onChange={(e) => setFloodRadius(parseInt(e.target.value))}
              className="w-full accent-blue-500"
            />
          </div>
        )}

        {simulationMode === 'critical' && (
          <div className="rounded-xl border border-red-950 bg-red-950/15 p-4 space-y-2 pt-2">
            <p className="text-xs text-red-400 font-bold flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Junction targets identified for sequential deletion:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {criticalNodes.slice(0, 3).map(id => (
                <span key={id} className="px-2 py-0.5 rounded-md bg-red-900/20 border border-red-900/40 text-red-300 text-[10px] font-mono">
                  {id}
                </span>
              ))}
            </div>
          </div>
        )}

        {simulationMode === 'custom' && (
          <div className="space-y-3 pt-2">
            <label className="text-xs text-slate-400 font-medium">Select node(s) to remove ({selectedNodes.size} selected):</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1.5 border border-slate-800 rounded-xl bg-slate-950/40">
              {[...graphData.nodes]
                .sort((a, b) => {
                  const isACrit = criticalNodes.includes(a.id);
                  const isBCrit = criticalNodes.includes(b.id);
                  if (isACrit && !isBCrit) return -1;
                  if (!isACrit && isBCrit) return 1;
                  return a.id.localeCompare(b.id);
                })
                .map(n => {
                  const isCrit = criticalNodes.includes(n.id);
                  const isSelected = selectedNodes.has(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => toggleNode(n.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-mono transition-all border ${
                        isSelected
                          ? 'bg-blue-600 border-blue-500 text-white font-bold'
                          : isCrit
                          ? 'bg-red-950/20 border-red-900/30 text-red-450 hover:border-red-800/40'
                          : 'bg-slate-900/50 border-slate-800/80 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <span>{n.id}</span>
                      {isCrit && !isSelected && <span className="text-[8px] bg-red-900/40 border border-red-900/60 px-1 rounded text-red-400">CRIT</span>}
                    </button>
                  );
                })}
            </div>
            <p className="text-[10px] text-slate-500 italic">* Critical bottlenecks are prioritized in red.</p>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            onClick={runSimulation}
            disabled={isRunning || (simulationMode === 'custom' && selectedNodes.size === 0)}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-650 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {isRunning ? 'Running Simulation…' : 'Run Simulation'}
          </button>
          {simulationResults && (
            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 text-slate-400 hover:text-white text-sm transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Results Panel */}
      {simulationResults && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <SimResultCard
              label="Before Connectivity"
              value={simulationResults.beforeConnectivity}
              unit="%"
            />
            <SimResultCard
              label="After Connectivity"
              value={simulationResults.afterConnectivity}
              unit="%"
            />
            <SimResultCard
              label="Connectivity Impact"
              value={simulationResults.delta}
              unit="%"
              delta={simulationResults.delta}
            />
            <SimResultCard
              label="Disconnected Regions"
              value={simulationResults.disconnectedComponents || 0}
            />
          </div>

          {/* Alert Impact Summary */}
          <div className={`rounded-xl border p-4 ${
            simulationResults.delta < -10
              ? 'border-red-900/50 bg-red-950/20 text-red-300'
              : simulationResults.delta < 0
              ? 'border-amber-900/50 bg-amber-950/20 text-amber-300'
              : 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'
          }`}>
            <p className="text-sm flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>
                Removing {simulationResults.removedNodes.length} node(s){' '}
                <span className="font-mono font-bold text-slate-200">[{simulationResults.removedNodes.join(', ')}]</span>{' '}
                {simulationResults.delta < 0 ? 'reduced' : 'maintained'} connectivity from{' '}
                <strong>{simulationResults.beforeConnectivity}%</strong> to <strong>{simulationResults.afterConnectivity}%</strong>{' '}
                (a change of <strong>{simulationResults.delta}%</strong>). The network is now fragmented into{' '}
                <strong>{simulationResults.disconnectedComponents || 1}</strong> disconnected components.
              </span>
            </p>
          </div>

          {/* Side-by-side graph map visualizer */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {['Before Simulation', 'After Simulation'].map((label, idx) => {
              const g = idx === 0 ? graphData : {
                nodes: graphData.nodes.filter(n => !simulationResults.removedNodes.includes(n.id)),
                edges: graphData.edges.filter(e => !simulationResults.removedNodes.includes(e.source) && !simulationResults.removedNodes.includes(e.target)),
              };
              return (
                <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
                  <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">{label} ({g.nodes.length} nodes)</p>
                  <div className="bg-slate-950 rounded-lg overflow-hidden border border-slate-900/50" style={{ height: 260 }}>
                    <svg width="100%" height="100%" viewBox="0 0 600 500" preserveAspectRatio="xMidYMid meet">
                      {g.edges.map((e, i) => {
                        const sn = graphData.nodes.find(n => n.id === e.source);
                        const tn = graphData.nodes.find(n => n.id === e.target);
                        if (!sn || !tn) return null;
                        
                        // Component color coding
                        const componentColors = [
                          '#3b82f6', // blue
                          '#a855f7', // purple
                          '#ec4899', // pink
                          '#f59e0b', // amber
                          '#10b981', // emerald
                          '#06b6d4', // cyan
                          '#f43f5e', // rose
                        ];
                        
                        const snComp = simulationResults.nodeComponents?.[e.source];
                        const tnComp = simulationResults.nodeComponents?.[e.target];
                        const edgeColor = (idx === 1 && snComp !== undefined && snComp === tnComp)
                          ? componentColors[snComp % componentColors.length]
                          : '#334155';
                        
                        return (
                          <line
                            key={i}
                            x1={sn.x * 0.5 + 10}
                            y1={sn.y * 0.5 + 10}
                            x2={tn.x * 0.5 + 10}
                            y2={tn.y * 0.5 + 10}
                            stroke={edgeColor}
                            strokeWidth={idx === 1 && snComp !== undefined && snComp === tnComp ? 1.5 : 1}
                            opacity={idx === 1 && snComp !== undefined && snComp === tnComp ? 0.75 : 0.4}
                          />
                        );
                      })}
                      
                      {g.nodes.map(n => {
                        const componentColors = [
                          '#3b82f6', // blue
                          '#a855f7', // purple
                          '#ec4899', // pink
                          '#f59e0b', // amber
                          '#10b981', // emerald
                          '#06b6d4', // cyan
                          '#f43f5e', // rose
                        ];
                        const compIdx = simulationResults.nodeComponents?.[n.id] ?? 0;
                        const fill = idx === 1 ? componentColors[compIdx % componentColors.length] : '#3b82f6';
                        return (
                          <circle
                            key={n.id}
                            cx={n.x * 0.5 + 10}
                            cy={n.y * 0.5 + 10}
                            r={idx === 1 ? 4 : 3}
                            fill={fill}
                            opacity={0.9}
                          />
                        );
                      })}
                      
                      {idx === 0 && simulationResults.removedNodes.map(id => {
                        const nd = graphData.nodes.find(n => n.id === id);
                        if (!nd) return null;
                        return (
                          <g key={id}>
                            <circle cx={nd.x * 0.5 + 10} cy={nd.y * 0.5 + 10}
                              r={7} fill="none" stroke="#ef4444" strokeWidth={2} strokeDasharray="3,3" />
                            <line x1={nd.x * 0.5 + 3} y1={nd.y * 0.5 + 3}
                              x2={nd.x * 0.5 + 17} y2={nd.y * 0.5 + 17}
                              stroke="#ef4444" strokeWidth={2} />
                            <line x1={nd.x * 0.5 + 17} y1={nd.y * 0.5 + 3}
                              x2={nd.x * 0.5 + 3} y2={nd.y * 0.5 + 17}
                              stroke="#ef4444" strokeWidth={2} />
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                  {idx === 1 && (
                    <div className="flex flex-wrap gap-2 text-[9px] font-mono text-slate-500 pt-1">
                      <span>Legend:</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> Giant Component</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-purple-500" /> Subnetwork B</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-pink-500" /> Subnetwork C</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Subnetwork D</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Affected paths table */}
          {simulationResults.affectedPaths.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
              <p className="text-sm font-medium text-white flex items-center gap-2">
                <Network className="h-4 w-4 text-blue-400" />
                Resilient Routing Impact Analysis (Shortest Paths)
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="text-left py-2 px-3">Path Source</th>
                      <th className="text-left py-2 px-3">Path Target</th>
                      <th className="text-left py-2 px-3">Transit Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simulationResults.affectedPaths.map((p, i) => (
                      <tr key={i} className="border-b border-slate-800/50 hover:bg-slate-800/20 transition-colors">
                        <td className="py-2 px-3 font-mono text-white">{p.source}</td>
                        <td className="py-2 px-3 font-mono text-white">{p.target}</td>
                        <td className="py-2 px-3">
                          {p.broken ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/40 border border-red-900/30 text-red-400">
                              <AlertTriangle className="h-3 w-3" /> Connection Severed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/40 border border-emerald-900/30 text-emerald-400">
                              <CheckCircle className="h-3 w-3" /> Successfully Rerouted
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
