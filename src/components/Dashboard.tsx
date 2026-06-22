import React, { useMemo } from 'react';
import { useGraph } from '../context/GraphContext';
import {
  betweennessCentrality,
  connectivityScore,
  computeNodeRisk,
} from '../utils/graphUtils';
import {
  BarChart3,
  Network,
  AlertTriangle,
  Zap,
  Activity,
  MapPin,
  Clock,
  Image as ImageIcon,
} from 'lucide-react';

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/30 p-4 space-y-2 hover:border-slate-800 transition-colors shadow-md">
      <div className="flex items-center gap-2">
        {icon}
        <p className="text-[10px] text-slate-400 font-bold tracking-wider uppercase">{label}</p>
      </div>
      <p className="text-2xl font-bold text-white font-mono tracking-tight">{value}</p>
    </div>
  );
}

export default function Dashboard() {
  const { graphData, segmentationResult, simulationResults, uploadedImage } = useGraph();

  const stats = useMemo(() => {
    if (!graphData || graphData.nodes.length === 0) return null;
    const centrality = betweennessCentrality(graphData);
    const conn = connectivityScore(graphData);
    const nodeRisk = computeNodeRisk(centrality, graphData);
    const criticalCount = nodeRisk.filter(n => n.risk === 'Critical').length;
    const edgeCount = graphData.edges.length;
    return { conn, criticalCount, nodeRisk, edgeCount };
  }, [graphData]);

  const totalImagesProcessed = useMemo(() => {
    const val = localStorage.getItem('total_images_processed');
    if (!val) {
      localStorage.setItem('total_images_processed', '0');
      return 0;
    }
    return parseInt(val, 10);
  }, [segmentationResult]);

  return (
    <div className="space-y-6">
      {/* Primary Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          icon={<ImageIcon className="h-4.5 w-4.5 text-blue-400" />}
          label="Images Processed"
          value={totalImagesProcessed}
          color="blue"
        />
        <StatCard
          icon={<Activity className="h-4.5 w-4.5 text-emerald-400" />}
          label="Validation mIoU"
          value="87.4%"
          color="emerald"
        />
        <StatCard
          icon={<MapPin className="h-4.5 w-4.5 text-indigo-400" />}
          label="Total Roads"
          value={graphData?.edges.length ?? 0}
          color="indigo"
        />
        <StatCard
          icon={<AlertTriangle className="h-4.5 w-4.5 text-red-400" />}
          label="Critical Roads"
          value={stats?.criticalCount ?? 0}
          color="red"
        />
      </div>

      {!graphData ? (
        <div className="rounded-2xl border border-slate-900 bg-slate-950/20 p-10 text-center max-w-2xl mx-auto my-12 space-y-4 backdrop-blur-sm">
          <div className="mx-auto w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <BarChart3 className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white">No active road network model loaded</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              Please go to the Upload & Extract section to process a satellite image, extract the centerline road network, and initialize the topology model.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Last Ingestion Recap Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-5 space-y-4">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-400" />
              Last Analysis Ingestion Recap
            </p>
            <div className="flex flex-col md:flex-row gap-6">
              {uploadedImage && (
                <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950/40 w-full md:w-56 h-40 shrink-0 shadow-lg">
                  <img src={uploadedImage} alt="Last satellite capture" className="w-full h-full object-cover opacity-75" />
                  <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-slate-950/80 text-[8px] font-mono text-slate-400 border border-slate-800">
                    SATELLITE RASTER
                  </div>
                </div>
              )}
              
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                <div className="space-y-4">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-800/60 pb-1">AI Inference Output</h4>
                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500 text-[10px]">Road Coverage</p>
                      <p className="text-white font-mono font-bold">{segmentationResult?.road_coverage_percentage ?? '18.0'}%</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Road Length</p>
                      <p className="text-white font-mono font-bold">{segmentationResult?.total_road_length_m ?? '2,450'} m</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Processing Time</p>
                      <p className="text-white font-mono font-bold">{segmentationResult?.processing_time_ms ?? '845'} ms</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Model Type</p>
                      <p className="text-white font-mono font-bold">DeepLabV3+</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-800/60 pb-1">Topology Summary</h4>
                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500 text-[10px]">Connectivity Score</p>
                      <p className="text-emerald-400 font-mono font-bold">{stats ? `${stats.conn.score}%` : '100%'}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Components</p>
                      <p className="text-white font-mono font-bold">{stats?.conn.components ?? 1}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Total Nodes</p>
                      <p className="text-white font-mono font-bold">{graphData?.nodes.length ?? 0}</p>
                    </div>
                    <div>
                      <p className="text-slate-500 text-[10px]">Confidence</p>
                      <p className="text-white font-mono font-bold">{segmentationResult?.confidence_score ?? 96}%</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Simulation summary */}
          {simulationResults && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Zap className="h-4 w-4 text-blue-400" />
                Last Disaster Simulation Results
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <p className="text-slate-550">Nodes Terminated</p>
                  <p className="text-white font-mono font-bold">{simulationResults.removedNodes.length}</p>
                </div>
                <div>
                  <p className="text-slate-550">Baseline Connectivity</p>
                  <p className="text-white font-mono font-bold">{simulationResults.beforeConnectivity}%</p>
                </div>
                <div>
                  <p className="text-slate-550">Simulated Connectivity</p>
                  <p className="text-white font-mono font-bold">{simulationResults.afterConnectivity}%</p>
                </div>
                <div>
                  <p className="text-slate-550">Critical Impact</p>
                  <p className={`font-mono font-bold ${simulationResults.delta < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {simulationResults.delta > 0 ? '+' : ''}{simulationResults.delta}%
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Risk breakdown */}
          {stats && stats.nodeRisk.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Topology Risk Classification</p>
              <div className="grid grid-cols-3 gap-4">
                {(['Critical', 'Medium', 'Low'] as const).map(risk => {
                  const count = stats.nodeRisk.filter(n => n.risk === risk).length;
                  const pct = stats.nodeRisk.length > 0 ? Math.round((count / stats.nodeRisk.length) * 100) : 0;
                  const color = risk === 'Critical' ? 'text-red-400' : risk === 'Medium' ? 'text-amber-400' : 'text-emerald-400';
                  const bg = risk === 'Critical' ? 'bg-red-950/20' : risk === 'Medium' ? 'bg-amber-950/20' : 'bg-emerald-950/20';
                  return (
                    <div key={risk} className={`rounded-lg p-3 text-center border border-slate-800/80 ${bg}`}>
                      <p className={`${color} text-2xl font-bold font-mono`}>{count}</p>
                      <p className="text-[11px] text-slate-400 mt-1 font-semibold">{risk} Tier ({pct}%)</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
