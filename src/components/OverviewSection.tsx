import React from 'react';
import { SUCCESS_METRICS } from '../data/requirementsData';
import { 
  Building, 
  Trees, 
  Workflow, 
  CheckCircle, 
  MapPin, 
  Clock, 
  TrendingUp, 
  LineChart
} from 'lucide-react';

interface MetricsCardProps {
  id: string;
  metric: string;
  target: string;
  baseline: string;
  verification: string;
}

const MetricCard: React.FC<MetricsCardProps> = ({ id, metric, target, baseline, verification }) => {
  return (
    <div id={`metric-card-${id}`} className="bg-[#16161a] rounded-xl border border-slate-800 p-5 shadow-xs transition-all hover:border-slate-700/80">
      <div className="flex items-start justify-between mb-3">
        <span className="font-mono text-[10px] font-bold text-slate-400 bg-slate-900 px-2.5 py-1 rounded uppercase tracking-wider border border-slate-800">
          {id}
        </span>
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-950/40 text-blue-400 border border-blue-900/45">
          <CheckCircle className="h-3.5 w-3.5" />
        </span>
      </div>
      <h4 className="font-sans font-semibold text-white text-sm md:text-base tracking-tight mb-2">
        {metric}
      </h4>
      <div className="grid grid-cols-2 gap-4 my-3 pt-3 border-t border-slate-800/80">
        <div>
          <span className="text-[10px] font-bold text-slate-505 uppercase tracking-wider block">Target Objective</span>
          <span className="text-sm font-semibold text-blue-400 block mt-0.5">{target}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-505 uppercase tracking-wider block">Legacy Baseline</span>
          <span className="text-sm font-semibold text-slate-400 block mt-0.5">{baseline}</span>
        </div>
      </div>
      <div className="bg-[#0c0c0e] rounded p-3 mt-3 text-xs text-slate-400 leading-relaxed border border-slate-850">
        <strong className="text-slate-300 block mb-0.5 font-medium">Verification Method:</strong>
        {verification}
      </div>
    </div>
  );
};

export default function OverviewSection() {
  return (
    <div id="overview-section" className="space-y-12 animate-fade-in">
      {/* Hero Header Section */}
      <div className="bg-gradient-to-br from-[#0c0c0e] inside to-[#16161a] border border-slate-800 rounded-2xl p-8 md:p-12 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 opacity-5 pointer-events-none transform translate-x-12 -translate-y-12">
          <Workflow className="w-96 h-96 text-white" />
        </div>
        <div className="relative z-10 max-w-4xl space-y-5">
          <span className="font-mono text-[10px] font-bold bg-blue-500/10 border border-blue-500/30 px-3 py-1.5 rounded uppercase tracking-widest text-blue-400">
            Functional Requirements Specification (FRS)
          </span>
          <h1 className="font-sans font-bold text-3xl md:text-5xl tracking-tight text-white leading-tight">
            Route Resilience Pipeline
          </h1>
          <p className="font-sans text-slate-300 text-base md:text-lg max-w-2xl font-light leading-relaxed">
            Occlusion-Robust Road Extraction &amp; Graph-Theoretic Criticality Analysis for Urban Mobility in Rapidly Expanding Metropolises.
          </p>
          <div className="flex flex-wrap gap-4 pt-4 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-1.5 bg-[#0c0c0e] px-3.5 py-2 rounded-lg border border-slate-800">
              <MapPin className="h-4 w-4 text-blue-500" /> Testbed: Bengaluru CTR Zone
            </span>
            <span className="flex items-center gap-1.5 bg-[#0c0c0e] px-3.5 py-2 rounded-lg border border-slate-800">
              <Clock className="h-4 w-4 text-blue-500" /> Epoch Target: June 2026
            </span>
            <span className="flex items-center gap-1.5 bg-[#0c0c0e] px-3.5 py-2 rounded-lg border border-slate-800">
              <TrendingUp className="h-4 w-4 text-blue-500" /> Success: Breaks/km &lt; 5
            </span>
          </div>
        </div>
      </div>

      {/* Core Objective Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-[#16161a] border border-slate-800 rounded-xl p-6 md:p-8 space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded bg-blue-950/60 border border-blue-900/50 text-blue-400 mb-4">
            <Trees className="h-6 w-6" />
          </div>
          <h3 className="font-sans font-bold text-xl text-white tracking-tight uppercase">The Core Problem</h3>
          <p className="font-sans text-slate-350 text-sm md:text-base leading-relaxed">
            High-resolution satellite-based road mapping is continuously bottlenecked by dense tree canopies, seasonal cloud cover, and urban shadow projections. These obstructions break the topological continuity of extracted road masks, yielding fractured maps unusable for automated emergency routing or logistical route scheduling.
          </p>
        </div>

        <div className="bg-[#16161a] border border-slate-800 rounded-xl p-6 md:p-8 space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded bg-blue-950/60 border border-blue-900/50 text-blue-400 mb-4">
            <Building className="h-6 w-6" />
          </div>
          <h3 className="font-sans font-bold text-xl text-white tracking-tight uppercase">The Proposed Solution</h3>
          <p className="font-sans text-slate-350 text-sm md:text-base leading-relaxed">
            An end-to-end mathematical and neural network pipeline that extracts topological centerlines from dense sensory clusters, reconstructs disjoint regions using spatial and channel attention layers, simplifies layout traces into weighted graph models, and maps multi-tier structural vulnerabilities using robust centrality algorithms.
          </p>
        </div>
      </div>

      {/* Success Metrics Chart Header */}
      <div className="space-y-6">
        <div className="flex items-baseline gap-4 mb-6">
          <h2 className="text-2xl md:text-3xl font-serif italic text-white flex items-center gap-3">
            <LineChart className="h-5.5 w-5.5 text-blue-400 self-center" /> Target Success Metrics &amp; Acceptances
          </h2>
          <div className="flex-1 h-px bg-slate-800"></div>
        </div>
        <p className="text-slate-400 text-sm md:text-base max-w-3xl">
          The following quantitative measures define compliance benchmarks required for project approval prior to deploying the operational system into production.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {SUCCESS_METRICS.map((obj) => (
            <MetricCard
              key={obj.id}
              id={obj.id}
              metric={obj.metric}
              target={obj.target}
              baseline={obj.baseline}
              verification={obj.verificationMethod}
            />
          ))}
        </div>
      </div>

      {/* System Framework Summary */}
      <div className="bg-[#16161a] rounded-xl p-8 text-slate-300 space-y-6 border border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="font-sans font-bold text-xl text-white tracking-tight flex items-center gap-2.5 uppercase">
            <Workflow className="h-5 w-5 text-blue-400" /> Pipeline Architecture Block Diagram
          </h3>
          <span className="font-mono text-[10px] text-blue-400 border border-blue-900 bg-blue-950/40 px-2 py-0.5 rounded">
            6 Core Modules
          </span>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed max-w-3xl">
          Each block forms a distinct, self-contained functional component within the repository system. The components accept serialized payloads from previous phases and pipeline their compiled outputs downstream.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4">
          {[
            { step: "01", title: "Data Ingestion", desc: "Sensory tiling, geo-reference synchronization, z-score radiometric grids.", badge: "GeoTIFF & LAS" },
            { step: "02", title: "Occlusion-Robust segmentation", desc: "Dilated convolutional layers, custom spatial-channel attention masks.", badge: "PyTorch Tensor" },
            { step: "03", title: "Mask Post-Processing", desc: "Zhang-Suen thinning skeleton formulations, shortest path connections.", badge: "Centerline Skeleton" },
            { step: "04", title: "Graph Construction", desc: "Geometric simplification with Douglas-Peucker alignment bounds.", badge: "NetworkX Graph" },
            { step: "05", title: "Criticality Analysis", desc: "Standard Betweenness, alpha-Eigenvectors, Current-Flow modeling.", badge: "Ranked CSV" },
            { step: "06", title: "Routing & Disruption Sim", desc: "Sequential blockage trials, giant component drop plotting, GeoJSONs.", badge: "GeoJSON Routes" }
          ].map((item, idx) => (
            <div key={idx} id={`flow-item-${idx}`} className="bg-[#0c0c0e] border border-slate-800/80 rounded-lg p-5 hover:border-slate-700 transition-all flex flex-col justify-between space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold text-blue-400 bg-blue-950/50 px-2 py-0.5 rounded border border-blue-900/60">
                    M-{item.step}
                  </span>
                  <span className="text-[9px] uppercase font-mono tracking-wider text-slate-500 font-bold bg-[#16161a] px-2 py-0.5 rounded border border-slate-800/55">
                    {item.badge}
                  </span>
                </div>
                <h4 className="font-sans font-semibold text-slate-100 text-sm pt-1">{item.title}</h4>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
