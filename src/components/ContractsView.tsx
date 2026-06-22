import React, { useState } from 'react';
import { FUNCTIONAL_MODULES } from '../data/requirementsData';
import { 
  FileCode, 
  Terminal, 
  Check, 
  Copy, 
  Layers, 
  Database,
  ArrowRight,
  Info
} from 'lucide-react';

export default function ContractsView() {
  const [activeModuleId, setActiveModuleId] = useState<number>(1);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedInputPayload, setCopiedInputPayload] = useState<boolean>(false);
  const [copiedOutputPayload, setCopiedOutputPayload] = useState<boolean>(false);

  const activeModule = FUNCTIONAL_MODULES.find(m => m.id === activeModuleId) || FUNCTIONAL_MODULES[0];

  const handleCopyText = (text: string, setCopied: React.Dispatch<React.SetStateAction<boolean>>) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div id="contracts-view" className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-fade-in">
      
      {/* Sidebar: Module selection */}
      <div className="lg:col-span-3 space-y-3">
        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block px-1">
          Select Module Contract
        </span>
        <div className="space-y-1">
          {FUNCTIONAL_MODULES.map((mod) => (
            <button
              id={`contract-nav-mod-${mod.id}`}
              key={mod.id}
              onClick={() => {
                setActiveModuleId(mod.id);
                setCopiedCode(false);
              }}
              className={`w-full text-left p-3 rounded text-xs font-medium transition-all ${
                activeModuleId === mod.id
                  ? 'bg-blue-600/10 border-l-2 border-blue-500 text-blue-400 font-semibold'
                  : 'bg-[#0c0c0e]/60 text-slate-400 border border-slate-800/60 hover:text-white hover:bg-slate-800/30'
              }`}
            >
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-500">Module {mod.id}</div>
              <div className="font-sans font-semibold mt-1 truncate text-white">{mod.title}</div>
            </button>
          ))}
        </div>

        <div className="p-4 bg-[#16161a] border border-slate-800 rounded-xl space-y-2 mt-4 text-xs">
          <span className="font-semibold text-slate-350 flex items-center gap-1.5"><Info className="h-4 w-4 text-slate-500" /> Contract Standards</span>
          <p className="text-slate-500 leading-relaxed font-sans">
            Contracts maintain strict formats for pipeline integration. Modifying shapes requires submitting changes to planning reviews.
          </p>
        </div>
      </div>

      {/* Main Details Board */}
      <div className="lg:col-span-9 space-y-6">
        
        {/* Module Header Overview */}
        <div className="bg-[#16161a] border border-slate-800 rounded-xl p-6 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-blue-400 bg-blue-950/40 px-2.5 py-1 rounded border border-blue-900/60 uppercase">
              MODULE 0{activeModule.id} INTERFACE SPEC
            </span>
            <span className="text-xs font-mono text-slate-450 font-bold bg-[#0c0c0e] border border-slate-850 px-2 py-0.5 rounded">
              Python Module Core: {activeModule.codeStub.filename}
            </span>
          </div>
          <h3 className="font-sans font-bold text-xl text-white tracking-tight">
            {activeModule.title} Requirements Contract
          </h3>
          <p className="text-sm font-sans text-slate-400 leading-relaxed">
            {activeModule.description} See payload layouts, data formats, and structural python boilerplate models for integration below.
          </p>
        </div>

        {/* INPUT / OUTPUT payload schemas group */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Input Schema Card */}
          <div className="bg-[#16161a] border border-slate-800 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between">
            <div className="p-4.5 border-b border-slate-850 flex items-center justify-between bg-[#16161a]">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Database className="h-4 w-4 text-slate-500" /> Incoming Payload Contract
              </span>
              <button
                id="copy-input-schema-btn"
                onClick={() => handleCopyText(activeModule.inputPayload.example || "", setCopiedInputPayload)}
                disabled={!activeModule.inputPayload.example}
                className={`p-1 px-2.5 rounded text-slate-400 text-[10px] font-mono font-bold border border-slate-850 transition-all flex items-center gap-1 bg-[#16161a] ${
                  activeModule.inputPayload.example ? 'hover:bg-slate-900 cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                {copiedInputPayload ? <Check className="h-3 w-3 text-emerald-450" /> : <Copy className="h-3 w-3" />}
                {copiedInputPayload ? "Copied!" : "Copy Example"}
              </button>
            </div>
            
            <div className="p-4 md:p-5 flex-1 space-y-4 font-mono text-[11px] leading-relaxed">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">Physical Format</span>
                <span className="text-slate-350 font-semibold bg-[#0c0c0e] px-1.5 py-0.5 rounded text-wrap block w-fit border border-slate-850">{activeModule.inputPayload.format}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">Incoming Attributes</span>
                <pre className="p-3 bg-[#0c0c0e] border border-slate-850 text-slate-400 rounded whitespace-pre-wrap overflow-x-auto text-[10.5px]">
                  {activeModule.inputPayload.schema}
                </pre>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">Example Payload Body</span>
                <pre className="p-3 bg-slate-950 border border-slate-900 text-blue-400/90 rounded whitespace-pre-wrap overflow-x-auto text-[10.5px] max-h-48 overflow-y-auto font-mono">
                  {activeModule.inputPayload.example || "No sample payload defined for this module."}
                </pre>
              </div>
            </div>
          </div>

          {/* Output Schema Card */}
          <div className="bg-[#16161a] border border-slate-800 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between">
            <div className="p-4.5 border-b border-slate-850 flex items-center justify-between bg-[#16161a]">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Layers className="h-4 w-4 text-slate-500" /> outgoing Payload Contract
              </span>
              <button
                id="copy-output-schema-btn"
                onClick={() => handleCopyText(activeModule.outputPayload.example || "", setCopiedOutputPayload)}
                disabled={!activeModule.outputPayload.example}
                className={`p-1 px-2.5 rounded text-slate-400 text-[10px] font-mono font-bold border border-slate-850 transition-all flex items-center gap-1 bg-[#16161a] ${
                  activeModule.outputPayload.example ? 'hover:bg-slate-900 cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                {copiedOutputPayload ? <Check className="h-3 w-3 text-emerald-450" /> : <Copy className="h-3 w-3" />}
                {copiedOutputPayload ? "Copied!" : "Copy Example"}
              </button>
            </div>
            
            <div className="p-4 md:p-5 flex-1 space-y-4 font-mono text-[11px] leading-relaxed">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">Physical Format</span>
                <span className="text-slate-350 font-semibold bg-[#0c0c0e] px-1.5 py-0.5 rounded text-wrap block w-fit border border-slate-850">{activeModule.outputPayload.format}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">Outgoing Attributes</span>
                <pre className="p-3 bg-[#0c0c0e] border border-slate-850 text-slate-400 rounded whitespace-pre-wrap overflow-x-auto text-[10.5px]">
                  {activeModule.outputPayload.schema}
                </pre>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">Example Output Body</span>
                <pre className="p-3 bg-slate-950 border border-slate-900 text-blue-400/90 rounded whitespace-pre-wrap overflow-x-auto text-[10.5px] max-h-48 overflow-y-auto font-mono">
                  {activeModule.outputPayload.example || "No sample output defined for this module."}
                </pre>
              </div>
            </div>
          </div>

        </div>

        {/* Python Code Boilerplate Box */}
        <div className="bg-[#16161a] border border-slate-800 rounded-xl overflow-hidden shadow-lg">
          <div className="p-4 bg-[#0c0c0e] border-b border-slate-800/80 flex items-center justify-between text-white">
            <span className="text-xs font-mono font-bold text-blue-400 flex items-center gap-2">
              <FileCode className="h-4 w-4" /> Python Boilerplate Model: {activeModule.codeStub.filename}
            </span>
            <button
              id="copy-code-stub-btn"
              onClick={() => handleCopyText(activeModule.codeStub.code, setCopiedCode)}
              className="p-1 px-3 rounded hover:bg-slate-900 text-slate-400 hover:text-white text-[10px] font-mono font-bold border border-slate-850 transition-all flex items-center gap-1.5 bg-[#16161a]"
            >
              {copiedCode ? <Check className="h-3 w-3 text-emerald-450" /> : <Copy className="h-3 w-3" />}
              {copiedCode ? "Copied Boilerplate!" : "Copy Code"}
            </button>
          </div>
          <div className="p-5 overflow-x-auto text-[11px] leading-relaxed font-mono text-slate-300 max-h-96">
            <pre className="whitespace-pre scrollbar-thin">
              {activeModule.codeStub.code}
            </pre>
          </div>
          <div className="p-3 bg-[#0c0c0e] text-[10px] border-t border-slate-800/65 text-slate-500 text-center flex items-center justify-center gap-2">
            <Terminal className="h-3.5 w-3.5 text-blue-400" /> Run this script locally:
            <span className="font-mono text-slate-300 bg-[#16161a] border border-slate-850 px-2 py-0.5 rounded">
              python src/models/{activeModule.codeStub.filename}
            </span>
          </div>
        </div>

      </div>
    </div>
  );
}
