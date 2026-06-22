import React, { useState } from 'react';
import { FUNCTIONAL_MODULES } from '../data/requirementsData';
import { 
  Search, 
  Layers, 
  HelpCircle,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet
} from 'lucide-react';

export default function RequirementsNavigator() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedModule, setSelectedModule] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [expandedReq, setExpandedReq] = useState<string | null>(null);

  // Group all requirements into a flat structure with module references
  const allReqs = FUNCTIONAL_MODULES.flatMap(mod => 
    mod.requirements.map(req => ({
      ...req,
      moduleName: mod.title,
      moduleId: mod.id,
      moduleKey: mod.key
    }))
  );

  const filteredReqs = allReqs.filter(req => {
    const matchesSearch = 
      req.id.toLowerCase().includes(searchTerm.toLowerCase()) || 
      req.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      req.description.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesModule = selectedModule === 'all' || req.moduleId.toString() === selectedModule;
    const matchesPriority = selectedPriority === 'all' || req.priority === selectedPriority;
    const matchesStatus = selectedStatus === 'all' || req.status === selectedStatus;

    return matchesSearch && matchesModule && matchesPriority && matchesStatus;
  });

  const toggleExpand = (id: string) => {
    if (expandedReq === id) {
      setExpandedReq(null);
    } else {
      setExpandedReq(id);
    }
  };

  const getPriorityBadgeColor = (prio: string) => {
    switch (prio) {
      case 'High':
        return 'bg-rose-950/40 text-rose-400 border-rose-900/60';
      case 'Medium':
        return 'bg-amber-950/40 text-amber-400 border-amber-900/60';
      case 'Low':
        return 'bg-blue-950/40 text-blue-400 border-blue-900/60';
      default:
        return 'bg-slate-900 text-slate-400 border-slate-800';
    }
  };

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'Implemented':
        return 'bg-emerald-950/40 text-emerald-400 border-emerald-900/60';
      case 'Approved':
        return 'bg-blue-950/40 text-blue-400 border-blue-900/60';
      case 'In Review':
        return 'bg-amber-950/40 text-amber-500 border-amber-900/60';
      default:
        return 'bg-slate-900 text-slate-400 border-slate-800';
    }
  };

  return (
    <div id="requirements-navigator" className="space-y-6 animate-fade-in">
      {/* Navigator Heading Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif italic text-2xl md:text-3xl text-white flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6 text-blue-400" /> Functional Requirements Explorer
          </h2>
          <p className="text-slate-450 text-sm mt-1">
            Browse, search and audit all {allReqs.length} specified functional rules of the Route Resilience core network.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono bg-[#16161a] px-3 py-1.5 rounded border border-slate-800 text-slate-400">
          <Layers className="h-4 w-4 text-blue-500" /> Selected: {filteredReqs.length} / {allReqs.length}
        </div>
      </div>

      {/* Interactive Filter Control Panel Bar */}
      <div className="bg-[#16161a] border border-slate-800 rounded-xl p-5 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
        {/* Search Field */}
        <div className="relative">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500">
            <Search className="h-4 w-4" />
          </span>
          <input
            id="search-reqs-input"
            type="text"
            placeholder="Search code, title, desc..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[#0c0c0e] border border-slate-800 rounded pl-10 pr-4 py-2 text-sm text-slate-300 placeholder-slate-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all"
          />
        </div>

        {/* Module Group Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-505 uppercase tracking-wider block md:hidden">Module:</span>
          <select
            id="module-filter-select"
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            className="w-full bg-[#0c0c0e] border border-slate-800 rounded px-3 py-2 text-sm text-slate-350 focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all [&>option]:bg-[#0c0c0e] [&>option]:text-slate-300"
          >
            <option value="all">Module: All Modules</option>
            {FUNCTIONAL_MODULES.map((mod) => (
              <option key={mod.id} value={mod.id.toString()}>
                M{mod.id} — {mod.title.slice(0, 24)}...
              </option>
            ))}
          </select>
        </div>

        {/* Priority Rating Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-505 uppercase tracking-wider block md:hidden">Priority:</span>
          <select
            id="priority-filter-select"
            value={selectedPriority}
            onChange={(e) => setSelectedPriority(e.target.value)}
            className="w-full bg-[#0c0c0e] border border-slate-800 rounded px-3 py-2 text-sm text-slate-350 focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all [&>option]:bg-[#0c0c0e] [&>option]:text-slate-300"
          >
            <option value="all">Priority: All Priorities</option>
            <option value="High">Priority: High</option>
            <option value="Medium">Priority: Medium</option>
            <option value="Low">Priority: Low</option>
          </select>
        </div>

        {/* Approval State Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-505 uppercase tracking-wider block md:hidden">Status:</span>
          <select
            id="status-filter-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full bg-[#0c0c0e] border border-slate-800 rounded px-3 py-2 text-sm text-slate-350 focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all [&>option]:bg-[#0c0c0e] [&>option]:text-slate-300"
          >
            <option value="all">Status: All Statuses</option>
            <option value="Implemented">Status: Implemented</option>
            <option value="Approved">Status: Approved</option>
            <option value="In Review">Status: In Review</option>
          </select>
        </div>
      </div>

      {/* Main Requirements Container List */}
      <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#16161a] shadow-xs">
        {filteredReqs.length === 0 ? (
          <div className="p-12 text-center">
            <AlertCircle className="h-10 w-10 text-slate-700 mx-auto mb-3" />
            <span className="text-base text-white font-bold block mb-1">No matching requirements</span>
            <p className="text-slate-500 text-sm">Modify search parameters to browse target definitions.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredReqs.map((req) => {
              const isExpanded = expandedReq === req.id;
              return (
                <div 
                  key={req.id} 
                  id={`req-row-${req.id}`}
                  className="transition-colors hover:bg-slate-800/20"
                >
                  {/* Summary Bar Layout */}
                  <div 
                    onClick={() => toggleExpand(req.id)}
                    className="p-5 flex items-center justify-between gap-4 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs font-bold text-blue-400 bg-blue-950/40 px-2.5 py-1 rounded border border-blue-900/60 shrink-0">
                        {req.id}
                      </span>
                      <div className="min-w-0">
                        <span className="font-sans font-semibold text-white hover:text-blue-400 text-sm md:text-base block truncate transition-colors">
                          {req.title}
                        </span>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-[10px] font-mono text-slate-400 bg-[#0c0c0e] px-2 py-0.5 rounded border border-slate-800">
                            {req.moduleName}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded border ${getPriorityBadgeColor(req.priority)} hidden sm:inline-block`}>
                        {req.priority}
                      </span>
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded border ${getStatusBadgeColor(req.status)}`}>
                        {req.status}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-550" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-550" />
                      )}
                    </div>
                  </div>

                  {/* Expanded Custom Detail Board Area */}
                  {isExpanded && (
                    <div className="px-5 pb-6 pt-1 bg-[#0c0c0e] border-t border-slate-800 space-y-4 animate-slide-down">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-3">
                        {/* Requirement Description Segment */}
                        <div className="col-span-2 space-y-2">
                          <span className="text-[10px] font-semibold text-slate-505 uppercase tracking-wider block">Requirement Specification</span>
                          <p className="font-sans text-sm text-slate-300 leading-relaxed bg-[#16161a] border border-slate-800 rounded-lg p-3.5 shadow-2xs">
                            {req.description}
                          </p>
                        </div>

                        {/* Metadata Details Deck */}
                        <div className="space-y-4 col-span-1">
                          <div>
                            <span className="text-[10px] font-semibold text-slate-505 uppercase tracking-wider block mb-1">Priority Mapping</span>
                            <span className={`inline-block text-xs font-medium px-2.5 py-1 rounded border ${getPriorityBadgeColor(req.priority)}`}>
                              {req.priority} Level
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-505 uppercase tracking-wider block mb-1.5">Compliance Target</span>
                            <span className="text-xs font-mono text-slate-350 bg-[#16161a] border border-slate-800 rounded px-2 py-1 shadow-2xs">
                              M-{req.moduleId} {req.moduleKey}.py
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Automated Verification/Testing Block */}
                      <div className="mt-4 p-4 rounded-lg bg-emerald-950/30 border border-emerald-900/50 text-emerald-350 space-y-2">
                        <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1.5 uppercase tracking-wider">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Acceptable Verification Metric
                        </span>
                        <p className="text-xs font-sans leading-relaxed text-emerald-300">
                          {req.verificationMethod}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Helpful Technical Note Footer box */}
      <div className="bg-[#16161a] border border-slate-800 text-slate-400 rounded-xl p-4.5 text-xs flex gap-3 leading-relaxed items-start">
        <HelpCircle className="h-4.5 w-4.5 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-250 font-medium">Compliance Review Policy Notice:</strong> Requirements marked as 
          <span className="font-mono text-emerald-400 bg-emerald-950/40 px-1 py-0.2 mx-1 rounded border border-emerald-900/50">Implemented</span>
          have accompanying testing logs inside our Continuous Integration (CI) artifacts folder. Requirements in
          <span className="font-mono text-amber-500 bg-amber-950/40 px-1 py-0.2 mx-1 rounded border border-amber-900/50">In Review</span> phase
          are currently undergoing manual peer inspections over localized testbeds in Bengaluru.
        </div>
      </div>
    </div>
  );
}
