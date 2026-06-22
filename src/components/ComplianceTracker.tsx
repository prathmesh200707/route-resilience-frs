import React, { useState, useMemo } from 'react';
import { FUNCTIONAL_MODULES, SUCCESS_METRICS, NON_FUNCTIONAL_REQS, GLOSSARY } from '../data/requirementsData';
import { 
  CheckSquare, 
  Square, 
  ClipboardCheck, 
  ArrowRight, 
  FileText, 
  Download,
  Percent,
  TrendingUp,
  AlertCircle
} from 'lucide-react';

export default function ComplianceTracker() {
  // Pull all requirements
  const initialReqs = useMemo(() => {
    return FUNCTIONAL_MODULES.flatMap(m => 
      m.requirements.map(r => ({
        ...r,
        moduleName: m.title,
        moduleId: m.id,
        checked: r.status === 'Implemented'
      }))
    );
  }, []);

  const [reqsList, setReqsList] = useState(initialReqs);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Toggle checklist states
  const toggleCheckbox = (id: string) => {
    setReqsList(prev => 
      prev.map(r => r.id === id ? { ...r, checked: !r.checked } : r)
    );
  };

  // Compile calculated coverage stats
  const stats = useMemo(() => {
    const total = reqsList.length;
    const completed = reqsList.filter(r => r.checked).length;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
    
    // Grouped by Priority
    const highTotal = reqsList.filter(r => r.priority === 'High').length;
    const highCompleted = reqsList.filter(r => r.priority === 'High' && r.checked).length;
    const highPercent = highTotal > 0 ? Math.round((highCompleted / highTotal) * 100) : 0;

    return { total, completed, progressPercent, highTotal, highCompleted, highPercent };
  }, [reqsList]);

  // Dynamic Markdown generator
  const generateMarkdownFRS = () => {
    let md = `# SOFTWARE REQUIREMENTS SPECIFICATION (SRS)\ntitle: Route Resilience FRS Model (Bengaluru)\ndate: June 2026\nversion: 1.0\n\n`;
    
    md += `## 1. Executive Summary\nModern Indian metropolises expand faster than GIS catalogs. Route Resilience solves occlusion-blindness in aerial deep learning structures by reconstructing disjoint networks, compiling spatial metrics, and tracing cascading bottleneck vulnerabilities.\n\n`;
    
    md += `## 2. Core Functional Requirements Map\n\n`;
    
    md += `| ID | Specification | Priority | Current Compliance status |\n`;
    md += `| --- | --- | --- | --- |\n`;
    reqsList.forEach(r => {
      md += `| ${r.id} | ${r.title} — ${r.description} | ${r.priority} | ${r.checked ? "✅ Implemented & Verified" : "⏳ Pending Approval / Review"} |\n`;
    });
    
    md += `\n## 3. Measurable Acceptance Targets\n\n`;
    SUCCESS_METRICS.forEach(sm => {
      md += `### ${sm.id}: ${sm.metric}\n- **Target Baseline**: ${sm.baseline}\n- **Required objective**: ${sm.target}\n- **Audit Strategy**: ${sm.verificationMethod}\n\n`;
    });

    md += `\n## 4. Non-Functional Specifications\n\n`;
    NON_FUNCTIONAL_REQS.forEach(nfr => {
      md += `### ${nfr.id}: ${nfr.category}\n- **Definition**: ${nfr.description}\n- **SLA Benchmark**: ${nfr.target}\n\n`;
    });

    md += `\n## 5. Technical Glossary\n\n`;
    GLOSSARY.forEach(gt => {
      md += `- **${gt.term}**: ${gt.definition} *(Project Impact: ${gt.impact})*\n`;
    });

    return md;
  };

  // Triggers local down-link write file write
  const handleDownloadMarkdown = () => {
    try {
      const text = generateMarkdownFRS();
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", "Route_Resilience_FRS.md");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div id="compliance-tracker" className="space-y-8 animate-fade-in">
      
      {/* Stat indicators dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Main completion gauge */}
        <div className="bg-[#16161a] border border-slate-800 rounded-xl p-6 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-505 uppercase tracking-widest block">Total Compliances Checked</span>
            <span className="text-3xl font-mono font-bold text-white block">
              {stats.completed} / {stats.total}
            </span>
            <span className="text-xs font-mono text-emerald-400 font-semibold block pt-1 flex items-center gap-1">
              <TrendingUp className="h-3.5 w-3.5" /> Checked progress levels
            </span>
          </div>

          <div className="relative h-20 w-20 flex items-center justify-center">
            {/* SVG custom gauge representation */}
            <svg className="w-full h-full transform -rotate-90">
              <circle cx="40" cy="40" r="32" stroke="rgba(255, 255, 255, 0.03)" strokeWidth="6" fill="transparent" />
              <circle 
                cx="40" 
                cy="40" 
                r="32" 
                stroke="#3B82F6" 
                strokeWidth="6" 
                fill="transparent" 
                strokeDasharray={2 * Math.PI * 32}
                strokeDashoffset={2 * Math.PI * 32 * (1 - stats.progressPercent / 100)}
              />
            </svg>
            <span className="absolute font-mono text-sm font-bold text-white">{stats.progressPercent}%</span>
          </div>
        </div>

        {/* High priority block */}
        <div className="bg-[#16161a] border border-slate-800 rounded-xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-505 uppercase tracking-widest block">Critical Priorities coverage</span>
            <span className="text-3xl font-mono font-bold text-white block mt-1">
              {stats.highCompleted} / {stats.highTotal}
            </span>
          </div>
          <div className="pt-2">
            <div className="h-2 w-full bg-slate-900 rounded-full overflow-hidden">
              <div 
                style={{ width: `${stats.highPercent}%` }} 
                className="h-full bg-rose-500 rounded-full transition-all"
              />
            </div>
            <span className="text-[10px] text-slate-500 block mt-1">
              High priority requirements form the operational minimum. Target: 100%. Current: {stats.highPercent}%.
            </span>
          </div>
        </div>

        {/* Document exporter shortcuts */}
        <div className="bg-gradient-to-br from-[#16161a] to-[#0c0c0e] text-white rounded-xl p-6 shadow-sm border border-slate-800 flex flex-col justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-blue-400 font-mono font-bold uppercase tracking-widest">COMPILE WRITTEN SPECIFICATION</span>
            <span className="font-sans font-bold text-lg block">Export FRS Document</span>
            <p className="text-[11px] text-slate-500 leading-normal">
              Creates a spatial software specifications markdown sheet mapping parameters and acceptance metrics.
            </p>
          </div>
          <button
            id="download-frs-doc-btn"
            onClick={handleDownloadMarkdown}
            className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-medium py-2 rounded text-xs transition-colors mt-4 shadow-xs cursor-pointer"
          >
            {downloadSuccess ? <ClipboardCheck className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            {downloadSuccess ? "Document Downloaded!" : "Download Route_Resilience_FRS.md"}
          </button>
        </div>

      </div>

      {/* Checklist section */}
      <div className="bg-[#16161a] border border-slate-800 rounded-xl shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-800/80 flex items-center justify-between bg-[#16161a]">
          <div>
            <h3 className="font-sans font-bold text-white text-sm md:text-base tracking-tight">
              Interactive Compliance Checklist Analyzer
            </h3>
            <p className="text-slate-500 text-xs mt-0.5 font-sans">
              Toggle checkmarks to review custom metrics tracking, and observe resulting progress curves overall.
            </p>
          </div>
          <span className="text-xs font-mono bg-blue-950/40 text-blue-400 border border-blue-900/60 px-2.5 py-1 rounded font-semibold shrink-0">
            {stats.completed} Checked
          </span>
        </div>

        <div className="divide-y divide-slate-800/80">
          {reqsList.map((req) => (
            <div 
              key={req.id} 
              id={`checklist-row-${req.id}`}
              onClick={() => toggleCheckbox(req.id)}
              className="p-4.5 flex items-start gap-4 hover:bg-slate-900/20 transition-colors cursor-pointer select-none"
            >
              <span className="shrink-0 mt-0.5 text-blue-400">
                {req.checked ? (
                  <CheckSquare className="h-5 w-5 text-blue-400" />
                ) : (
                  <Square className="h-5 w-5 text-slate-700 hover:text-slate-500" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-xs font-bold text-slate-500">{req.id}</span>
                  <span className={`font-sans font-semibold text-sm ${req.checked ? "text-white" : "text-slate-400"}`}>
                    {req.title}
                  </span>
                  <span className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded shrink-0 border ${
                    req.priority === 'High' 
                      ? "bg-rose-950/30 text-rose-400 border-rose-900/40" 
                      : "bg-amber-950/30 text-amber-400 border-amber-900/40"
                  }`}>
                    {req.priority}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed mt-1 font-sans">
                  {req.description}
                </p>
              </div>

              <span className="text-[10px] font-mono bg-[#0c0c0e] border border-slate-805 px-2 py-0.5 rounded text-slate-500 hidden sm:inline-block shrink-0">
                M0{req.moduleId} {req.moduleName.split(' ')[0]}
              </span>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
