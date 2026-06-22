import React, { useMemo, useState } from 'react';
import { useGraph } from '../context/GraphContext';
import {
  betweennessCentrality,
  connectivityScore,
  degreeDistribution,
  computeNodeRisk,
  GraphData,
} from '../utils/graphUtils';
import {
  Network,
  AlertTriangle,
  CheckCircle,
  Download,
  Filter,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

function downloadCsv(rows: Record<string, string | number>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csv = [headers.join(','), ...rows.map(r => headers.map(h => r[h]).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function DonutChart({ data, labels, colors }: { data: number[]; labels: string[]; colors: string[] }) {
  const total = data.reduce((s, v) => s + v, 0);
  if (total === 0) return <div className="text-slate-500 text-xs">No data</div>;
  let cumulative = 0;
  const segments = data.map((val, i) => {
    const pct = (val / total) * 100;
    const start = (cumulative / total) * 360;
    cumulative += val;
    const end = (cumulative / total) * 360;
    return { start, end, color: colors[i], label: labels[i], value: val, pct };
  });

  const gradParts = segments.map(
    (s) => `${s.color} ${s.start}deg ${s.end}deg`
  );

  return (
    <div className="flex items-center gap-4">
      <div
        className="w-24 h-24 rounded-full shrink-0"
        style={{
          background: `conic-gradient(${gradParts.join(', ')})`,
        }}
      />
      <div className="space-y-1.5">
        {segments.map((s, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: s.color }} />
            <span className="text-slate-400">{s.label}</span>
            <span className="text-white font-mono ml-auto">{s.value} ({Math.round(s.pct)}%)</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CriticalityBarChart({ nodes }: { nodes: Array<{ nodeId: string; betweenness: number; risk: string }> }) {
  const maxVal = Math.max(...nodes.map(n => n.betweenness), 0.001);
  return (
    <div className="flex items-end gap-3 h-32 pt-4 px-2 overflow-x-auto">
      {nodes.map((n) => {
        const barColor = n.risk === 'Critical' ? '#ef4444' : n.risk === 'Medium' ? '#f59e0b' : '#22c55e';
        const pctHeight = (n.betweenness / maxVal) * 100;
        return (
          <div key={n.nodeId} className="flex-1 flex flex-col items-center gap-1.5 min-w-[36px] group relative">
            {/* Tooltip on hover */}
            <div className="absolute bottom-full mb-1 scale-0 group-hover:scale-100 transition-all bg-slate-950 text-white text-[9px] px-1.5 py-0.5 rounded border border-slate-800 font-mono shadow-xl z-20 whitespace-nowrap">
              BC: {n.betweenness.toFixed(4)}
            </div>
            <span className="text-[9px] text-slate-400 font-mono font-bold">{n.betweenness.toFixed(2)}</span>
            <div
              className="w-full rounded-t-md transition-all duration-500 hover:brightness-110"
              style={{
                height: `${pctHeight}%`,
                background: barColor,
                minHeight: n.betweenness > 0 ? 4 : 0,
              }}
            />
            <span className="text-[9px] text-slate-400 font-mono font-bold truncate max-w-[32px]">{n.nodeId}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function GraphAnalysis() {
  const { graphData } = useGraph();
  const [riskFilter, setRiskFilter] = useState<'All' | 'Critical' | 'Medium' | 'Low'>('All');
  const [sortBy, setSortBy] = useState<'betweenness' | 'degree' | 'risk'>('betweenness');
  const [sortAsc, setSortAsc] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const analysis = useMemo(() => {
    if (!graphData || graphData.nodes.length === 0) return null;
    const centrality = betweennessCentrality(graphData);
    const conn = connectivityScore(graphData);
    const nodeRisk = computeNodeRisk(centrality, graphData);
    const degDist = degreeDistribution(graphData);
    return { centrality, conn, nodeRisk, degDist };
  }, [graphData]);

  const topCriticalNodes = useMemo(() => {
    if (!analysis) return [];
    return [...analysis.nodeRisk]
      .sort((a, b) => b.betweenness - a.betweenness)
      .slice(0, 10);
  }, [analysis]);

  const filteredNodes = useMemo(() => {
    if (!analysis) return [];
    let nodes = [...analysis.nodeRisk];
    if (riskFilter !== 'All') nodes = nodes.filter(n => n.risk === riskFilter);
    nodes.sort((a, b) => {
      const va = sortBy === 'risk'
        ? (a.risk === 'Critical' ? 3 : a.risk === 'Medium' ? 2 : 1)
        : a[sortBy];
      const vb = sortBy === 'risk'
        ? (b.risk === 'Critical' ? 3 : b.risk === 'Medium' ? 2 : 1)
        : b[sortBy];
      return sortAsc ? va - vb : vb - va;
    });
    return nodes;
  }, [analysis, riskFilter, sortBy, sortAsc]);

  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] text-slate-500">
        <Network className="h-16 w-16 mb-4 opacity-30" />
        <p className="text-sm">No graph data available</p>
        <p className="text-xs mt-1">Upload a satellite image and run segmentation first</p>
      </div>
    );
  }

  if (!analysis) return null;

  const riskCounts = { Critical: 0, Medium: 0, Low: 0 };
  analysis.nodeRisk.forEach(n => riskCounts[n.risk]++);

  const toggleSort = (col: 'betweenness' | 'degree' | 'risk') => {
    if (sortBy === col) setSortAsc(!sortAsc);
    else { setSortBy(col); setSortAsc(false); }
  };

  const SortIcon = ({ col }: { col: string }) => (
    sortBy === col
      ? sortAsc ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />
      : null
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-xs text-slate-400 mb-1">Total Nodes</p>
          <p className="text-2xl font-bold text-white font-mono">{graphData.nodes.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-xs text-slate-400 mb-1">Total Edges</p>
          <p className="text-2xl font-bold text-white font-mono">{graphData.edges.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-xs text-slate-400 mb-1">Connectivity</p>
          <div className="flex items-center gap-2">
            <p className="text-2xl font-bold text-white font-mono">{analysis.conn.score}%</p>
            {analysis.conn.components === 1
              ? <CheckCircle className="h-4 w-4 text-emerald-400" />
              : <AlertTriangle className="h-4 w-4 text-amber-400" />}
          </div>
          <p className="text-[10px] text-slate-500">{analysis.conn.components} component(s)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Interactive Graph Map */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
          <p className="text-sm font-medium text-white flex items-center gap-2">
            <Network className="h-4 w-4 text-blue-400" />
            Graph Map
          </p>
          <div className="relative bg-slate-950 rounded-lg overflow-hidden" style={{ height: 360 }}>
            <svg width="100%" height="100%" viewBox="0 0 600 500" preserveAspectRatio="xMidYMid meet">
              {graphData.edges.map((e, i) => {
                const sn = graphData.nodes.find(n => n.id === e.source);
                const tn = graphData.nodes.find(n => n.id === e.target);
                if (!sn || !tn) return null;
                return (
                  <line
                    key={i}
                    x1={sn.x * 0.5 + 10}
                    y1={sn.y * 0.5 + 10}
                    x2={tn.x * 0.5 + 10}
                    y2={tn.y * 0.5 + 10}
                    stroke="#334155"
                    strokeWidth={1.5}
                  />
                );
              })}
              {graphData.nodes.map(n => {
                const risk = analysis.nodeRisk.find(r => r.nodeId === n.id)?.risk || 'Low';
                const fill = risk === 'Critical' ? '#ef4444' : risk === 'Medium' ? '#f59e0b' : '#22c55e';
                const isHovered = hoveredNode === n.id;
                return (
                  <circle
                    key={n.id}
                    cx={n.x * 0.5 + 10}
                    cy={n.y * 0.5 + 10}
                    r={isHovered ? 6 : 4}
                    fill={fill}
                    opacity={isHovered ? 1 : 0.8}
                    stroke={isHovered ? '#fff' : 'none'}
                    strokeWidth={isHovered ? 2 : 0}
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredNode(n.id)}
                    onMouseLeave={() => setHoveredNode(null)}
                  />
                );
              })}
            </svg>
            {hoveredNode && (() => {
              const nodeInfo = analysis.nodeRisk.find(r => r.nodeId === hoveredNode);
              const rawNode = graphData.nodes.find(n => n.id === hoveredNode);
              if (!nodeInfo || !rawNode) return null;

              const svgX = rawNode.x * 0.5 + 10;
              const svgY = rawNode.y * 0.5 + 10;
              const pctLeft = (svgX / 600) * 100;
              const pctTop = (svgY / 500) * 100;

              return (
                <div
                  className="absolute pointer-events-none bg-slate-950/95 border border-slate-800 p-2.5 rounded-lg text-[10px] space-y-1 font-mono z-25 backdrop-blur shadow-2xl min-w-[130px] transition-all duration-75"
                  style={{
                    left: `${pctLeft}%`,
                    top: `${pctTop}%`,
                    transform: 'translate(-50%, -115%)',
                  }}
                >
                  <p className="text-white font-bold text-xs border-b border-slate-800 pb-1 mb-1.5 flex items-center gap-1.5">
                    <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: nodeInfo.risk === 'Critical' ? '#ef4444' : nodeInfo.risk === 'Medium' ? '#f59e0b' : '#22c55e' }} />
                    Node: {nodeInfo.nodeId}
                  </p>
                  <p className="text-slate-400">BC Score: <span className="text-white font-bold">{nodeInfo.betweenness.toFixed(4)}</span></p>
                  <p className="text-slate-400">Degree: <span className="text-white font-bold">{nodeInfo.degree}</span></p>
                  <p className="text-slate-400">Risk Tier: <span className="text-white font-bold uppercase">{nodeInfo.risk}</span></p>
                </div>
              );
            })()}
            <div className="absolute bottom-2 right-2 flex gap-3 text-[10px]">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> Critical</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Medium</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Low</span>
            </div>
          </div>
        </div>

        {/* Risk Distribution */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
          <p className="text-sm font-medium text-white">Risk Distribution</p>
          <DonutChart
            data={[riskCounts.Critical, riskCounts.Medium, riskCounts.Low]}
            labels={['Critical', 'Medium', 'Low']}
            colors={['#ef4444', '#f59e0b', '#22c55e']}
          />
          <div className="pt-2 border-t border-slate-800/60">
            <p className="text-xs text-slate-400 mb-2">Top Critical Nodes (Betweenness Centrality)</p>
            <CriticalityBarChart nodes={topCriticalNodes} />
          </div>
        </div>
      </div>

      {/* Node Risk Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="text-sm font-medium text-white">Node Risk Table</p>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-xs">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              {(['All', 'Critical', 'Medium', 'Low'] as const).map(r => (
                <button
                  key={r}
                  onClick={() => setRiskFilter(r)}
                  className={`px-2 py-1 rounded text-xs transition-colors ${
                    riskFilter === r
                      ? r === 'Critical' ? 'bg-red-600 text-white' : r === 'Medium' ? 'bg-amber-600 text-white' : r === 'Low' ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button
              onClick={() => downloadCsv(
                filteredNodes.map(n => ({ nodeId: n.nodeId, betweenness: n.betweenness, degree: n.degree, risk: n.risk })),
                'node_risk_table.csv'
              )}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 text-slate-400 hover:text-white text-xs transition-colors"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="text-left py-2 px-3">Node</th>
                <th className="text-left py-2 px-3">Pixel X</th>
                <th className="text-left py-2 px-3">Pixel Y</th>
                <th className="text-left py-2 px-3 cursor-pointer select-none" onClick={() => toggleSort('betweenness')}>
                  Betweenness <SortIcon col="betweenness" />
                </th>
                <th className="text-left py-2 px-3 cursor-pointer select-none" onClick={() => toggleSort('degree')}>
                  Degree <SortIcon col="degree" />
                </th>
                <th className="text-left py-2 px-3 cursor-pointer select-none" onClick={() => toggleSort('risk')}>
                  Risk <SortIcon col="risk" />
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredNodes.slice(0, 20).map(n => {
                const rawNode = graphData.nodes.find(nd => nd.id === n.nodeId);
                const pxX = rawNode ? Math.round(rawNode.x) : 0;
                const pxY = rawNode ? Math.round(rawNode.y) : 0;
                return (
                  <tr
                    key={n.nodeId}
                    className={`border-b border-slate-800/50 transition-colors cursor-pointer ${
                      hoveredNode === n.nodeId ? 'bg-slate-800/60' : 'hover:bg-slate-800/30'
                    }`}
                    onMouseEnter={() => setHoveredNode(n.nodeId)}
                    onMouseLeave={() => setHoveredNode(null)}
                  >
                    <td className="py-2 px-3 font-mono text-white">{n.nodeId}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{pxX}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{pxY}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{n.betweenness.toFixed(4)}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">{n.degree}</td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        n.risk === 'Critical' ? 'bg-red-900/40 text-red-400' :
                        n.risk === 'Medium' ? 'bg-amber-900/40 text-amber-400' :
                        'bg-emerald-900/40 text-emerald-400'
                      }`}>
                        {n.risk}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-slate-600">{filteredNodes.length} node(s) shown</p>
      </div>
    </div>
  );
}
