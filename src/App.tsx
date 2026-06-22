import React, { useState } from 'react';
import { GraphProvider, useGraph } from './context/GraphContext';
import RoadExtraction from './components/RoadExtraction';
import GraphAnalysis from './components/GraphAnalysis';
import FailureSimulation from './components/FailureSimulation';
import Dashboard from './components/Dashboard';
import {
  Workflow,
  ShieldCheck,
  Upload,
  Network,
  Zap,
  BarChart3,
  BookOpen,
} from 'lucide-react';

type Tab = 'dashboard' | 'upload' | 'graph' | 'simulation';

const tabs: { id: Tab; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="h-4.5 w-4.5" />, desc: 'Key performance indicators and model summary metrics' },
  { id: 'upload', label: 'Upload & Extract', icon: <Upload className="h-4.5 w-4.5" />, desc: 'AI-assisted satellite road segmentation and break repairing' },
  { id: 'graph', label: 'Graph Analysis', icon: <Network className="h-4.5 w-4.5" />, desc: 'Visual network metrics and criticality bottleneck assessment' },
  { id: 'simulation', label: 'Failure Simulation', icon: <Zap className="h-4.5 w-4.5" />, desc: 'Simulate disaster failures and quantify topology resilience' },
];

function AppContent() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const { graphData } = useGraph();

  const activeTabMeta = tabs.find(t => t.id === activeTab)!;

  return (
    <div className="flex min-h-screen bg-[#0c0c0e] text-slate-300 font-sans antialiased selection:bg-blue-500/30 selection:text-white">
      {/* Sidebar Navigation */}
      <aside className="w-[260px] bg-[#08080a] border-r border-slate-900/80 flex flex-col justify-between h-screen sticky top-0 shrink-0 z-30">
        <div className="flex flex-col">
          {/* Logo / Header */}
          <div className="p-6 border-b border-slate-900/80 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400 shadow-md shrink-0">
              <Workflow className="h-5 w-5" />
            </div>
            <div>
              <span className="font-sans font-black text-white tracking-tight text-sm block leading-tight">
                Route Resilience AI
              </span>
              <span className="text-[10px] font-sans font-semibold text-slate-500 block leading-tight mt-0.5">
                Urban road criticality platform
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-4 space-y-1.5 flex-1">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              const isDisabled = (tab.id === 'graph' || tab.id === 'simulation') && !graphData;

              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  disabled={isDisabled}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold tracking-wide transition-all ${
                    isActive
                      ? 'bg-blue-600/10 text-white border-l-2 border-blue-500 pl-[14px]'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900/60 disabled:opacity-20 disabled:cursor-not-allowed border-l-2 border-transparent'
                  }`}
                >
                  <span className={isActive ? 'text-blue-400' : 'text-slate-500'}>
                    {tab.icon}
                  </span>
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* About section at bottom */}
        <div className="p-5 border-t border-slate-900 bg-slate-950/20 text-[10px] text-slate-500 leading-relaxed space-y-2">
          <div className="flex items-center gap-1.5 text-slate-400 font-bold text-[11px]">
            <BookOpen className="h-3.5 w-3.5 text-blue-500/70" />
            <span>About Platform</span>
          </div>
          <p>
            Route Resilience AI uses deep learning (DeepLabV3+) and graph-theory centrality to map road networks, identify structural bottlenecks, and simulate cascading failure resilience during urban flooding and disasters.
          </p>
          <div className="pt-1.5 border-t border-slate-900/60 flex items-center justify-between text-[9px] font-mono text-slate-600">
            <span>v1.0.0</span>
            <span>PyTorch Core</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-[#0c0c0e]/80 backdrop-blur-md border-b border-slate-900/80 px-6 py-4 flex items-center justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1 font-mono">
              <span>Platform</span>
              <span className="text-slate-700">/</span>
              <span className="text-blue-500/80">{activeTabMeta.label}</span>
            </div>
            <h1 className="text-base font-bold text-white tracking-tight leading-none">
              {activeTabMeta.label}
            </h1>
            <p className="text-[11px] text-slate-500 font-medium mt-1 font-sans truncate">
              {activeTabMeta.desc}
            </p>
          </div>
          
          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[9px] font-mono font-bold uppercase rounded bg-blue-950/30 text-blue-400 border border-blue-900/40">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-400" /> DEEPLABV3+ ACTIVE
            </span>
          </div>
        </header>

        {/* Active Page View */}
        <main className="flex-1 p-6 md:p-8 max-w-7xl w-full mx-auto overflow-y-auto">
          {activeTab === 'dashboard' && <Dashboard />}
          {activeTab === 'upload' && <RoadExtraction />}
          {activeTab === 'graph' && <GraphAnalysis />}
          {activeTab === 'simulation' && <FailureSimulation />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <GraphProvider>
      <AppContent />
    </GraphProvider>
  );
}
