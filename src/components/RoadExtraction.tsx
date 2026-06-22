import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useGraph } from '../context/GraphContext';
import {
  Upload,
  Download,
  Loader2,
  AlertTriangle,
  CheckCircle,
  Image as ImageIcon,
  Layers,
  Scan,
  RotateCcw,
  Sliders,
  Workflow,
  ThumbsUp,
  ThumbsDown,
  Pencil,
  Eraser,
  Trash2,
  Send,
  X,
  Activity,
  MapPin,
  Ruler,
} from 'lucide-react';

interface SegmentationResult {
  road_mask: string;
  skeleton_image: string;
  overlay_image: string;
  road_coverage_percentage: number;
  breaks_count: number;
  processing_time_ms: number;
  weights_loaded: boolean;
  optimal_threshold: number;
  total_road_length_m: number;
  intersection_count: number;
  confidence_score: number;
  model_parameters: {
    device_target: string;
    threshold_limit: number;
    resolution: string;
  };
}

interface DeepLabStatus {
  configured: boolean;
  weights_loaded?: boolean;
  device?: string;
  message: string;
}

type ViewMode = 'overlay' | 'skeleton' | 'mask' | 'original' | 'fixed_combined' | 'fixed_skeleton';
type CorrectionVote = 'approved' | 'rejected' | null;

function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function ConfidenceBar({ score }: { score: number }) {
  const color =
    score >= 70
      ? 'bg-emerald-500'
      : score >= 40
      ? 'bg-amber-500'
      : 'bg-rose-500';
  const textColor =
    score >= 70
      ? 'text-emerald-400'
      : score >= 40
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div className="flex items-center gap-2 w-full">
      <div className="flex-1 h-1.5 rounded-full bg-slate-700 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
        />
      </div>
      <span className={`font-mono text-xs font-bold ${textColor}`}>{score}%</span>
    </div>
  );
}

export default function RoadExtraction() {
  const { setGraphData, setSegmentationResult, setUploadedImage: setCtxImage, graphData } = useGraph();
  const [deeplabStatus, setDeepLabStatus] = useState<DeepLabStatus | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [criticalityResult, setCriticalityResult] = useState<Array<{
    road_id: string;
    score: number;
    risk: 'HIGH' | 'MEDIUM' | 'LOW';
    coordinates: [[number, number], [number, number]];
  }> | null>(null);
  const [isAnalyzingCriticality, setIsAnalyzingCriticality] = useState(false);
  const [highlightCritical, setHighlightCritical] = useState(true);
  const [imgDims, setImgDims] = useState<{ w: number; h: number; nw: number; nh: number } | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SegmentationResult | null>(null);
  const [threshold, setThreshold] = useState(0.5);
  const [thresholdMode, setThresholdMode] = useState<'auto' | 'manual'>('auto');
  const [viewMode, setViewMode] = useState<ViewMode>('overlay');
  const [dragActive, setDragActive] = useState(false);
  const [fixedResult, setFixedResult] = useState<{
    skeleton_fixed: string;
    new_connections: string;
    combined_overlay: string;
    fixed_overlay: string;
    breaks_highlight: string;
    breaks_before: number;
    breaks_after: number;
  } | null>(null);
  const [isFixing, setIsFixing] = useState(false);

  // --- Correction panel state ---
  const [correctionVote, setCorrectionVote] = useState<CorrectionVote>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushSize, setBrushSize] = useState(8);
  const [isErasing, setIsErasing] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [trainingStatus, setTrainingStatus] = useState<string | null>(null);
  const [trainingSuccess, setTrainingSuccess] = useState<boolean | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const lastPos = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    fetch('/api/deeplab-status')
      .then((r) => r.json())
      .then(setDeepLabStatus)
      .catch(() =>
        setDeepLabStatus({
          configured: false,
          message: 'Cannot reach backend.',
        })
      );
  }, []);

  const runSegmentation = useCallback(
    async (base64Image: string, name: string, thresh: number, mode?: 'auto' | 'manual') => {
      setIsProcessing(true);
      setError(null);

      try {
        const res = await fetch('/api/segment-roads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64Image, threshold: thresh, threshold_mode: mode || thresholdMode }),
        });

        const json = await res.json();

        if (!res.ok) {
          throw new Error(json.message || json.error || `HTTP ${res.status}`);
        }

        setResult(json.data);
        setFileName(name);
        setSegmentationResult(json.data);
        setCtxImage(base64Image);

        // Increment total_images_processed count in localStorage
        const currentCountStr = localStorage.getItem('total_images_processed');
        const currentCount = currentCountStr ? parseInt(currentCountStr, 10) : 12;
        localStorage.setItem('total_images_processed', (currentCount + 1).toString());

        // Extract graph from skeleton in background
        fetch('/api/extract-graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skeleton: json.data.skeleton_image }),
        })
          .then(r => r.json())
          .then(g => {
            if (g.success && g.data && g.data.nodes.length > 0) {
              setGraphData(g.data);
            }
          })
          .catch(() => {});
      } catch (err: any) {
        setError(err.message || 'Segmentation failed.');
        setResult(null);
      } finally {
        setIsProcessing(false);
      }
    },
    []
  );

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPEG, PNG, TIFF, WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;
      setUploadedImage(base64);
      setFixedResult(null);
      setCorrectionVote(null);
      setTrainingStatus(null);
      setTrainingSuccess(null);
      setCriticalityResult(null);
      resetCanvas();
      runSegmentation(base64, file.name, threshold, thresholdMode);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const handleReprocess = () => {
    if (uploadedImage) {
      setFixedResult(null);
      setCorrectionVote(null);
      setTrainingStatus(null);
      setTrainingSuccess(null);
      setCriticalityResult(null);
      resetCanvas();
      runSegmentation(uploadedImage, fileName || 'image.png', threshold, thresholdMode);
    }
  };

  const handleReset = () => {
    setUploadedImage(null);
    setFileName(null);
    setResult(null);
    setFixedResult(null);
    setCriticalityResult(null);
    setError(null);
    setViewMode('overlay');
    setCorrectionVote(null);
    setTrainingStatus(null);
    setTrainingSuccess(null);
    resetCanvas();
  };

  const handleFixBreaks = async () => {
    if (!uploadedImage || !result) return;
    setIsFixing(true);
    setError(null);

    try {
      const res = await fetch('/api/fix-breaks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: uploadedImage,
          skeleton: result.skeleton_image,
          threshold,
          threshold_mode: thresholdMode,
          max_gap: 80,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.message || json.error || `HTTP ${res.status}`);
      }

      setFixedResult(json.data);
      setViewMode('fixed_combined');

      // Re-extract graph from fixed skeleton
      if (json.data.skeleton_fixed) {
        fetch('/api/extract-graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skeleton: json.data.skeleton_fixed }),
        })
          .then(r => r.json())
          .then(g => {
            if (g.success && g.data && g.data.nodes.length > 0) {
              setGraphData(g.data);
            }
          })
          .catch(() => {});
      }
    } catch (err: any) {
      setError(err.message || 'Fix breaks failed.');
    } finally {
      setIsFixing(false);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImgDims({
      w: img.clientWidth,
      h: img.clientHeight,
      nw: img.naturalWidth,
      nh: img.naturalHeight,
    });
    if (correctionVote === 'rejected') {
      initCanvas();
    }
  };

  const handleAnalyzeCriticality = async () => {
    if (!graphData) return;
    setIsAnalyzingCriticality(true);
    setError(null);

    try {
      const res = await fetch('/api/graph/critical', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes: graphData.nodes,
          edges: graphData.edges,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || json.error || `HTTP ${res.status}`);
      }

      setCriticalityResult(json.data);
    } catch (err: any) {
      setError(err.message || 'Criticality analysis failed.');
    } finally {
      setIsAnalyzingCriticality(false);
    }
  };

  // ---------- Canvas drawing helpers ----------
  // Wipe just the drawn pixels — canvas overlay stays visible
  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  // Wipe pixels AND collapse canvas size (used when leaving correction mode)
  const resetCanvas = () => {
    clearCanvas();
    setCanvasSize(null);
  };

  const initCanvas = () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    // Use rendered CSS dimensions so drawing coords match the displayed image 1:1
    const rect = img.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    canvas.width = w;
    canvas.height = h;
    setCanvasSize({ w, h });
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, w, h);
  };

  const getCanvasPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const pos = getCanvasPos(e);
    lastPos.current = pos;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = isErasing ? 'destination-out' : 'source-over';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getCanvasPos(e);
    ctx.globalCompositeOperation = isErasing ? 'destination-out' : 'source-over';
    ctx.strokeStyle = isErasing ? 'rgba(0,0,0,1)' : 'rgba(255,255,255,0.9)';
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (lastPos.current) {
      ctx.beginPath();
      ctx.moveTo(lastPos.current.x, lastPos.current.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }
    lastPos.current = pos;
  };

  const handleCanvasMouseUp = () => {
    setIsDrawing(false);
    lastPos.current = null;
  };

  const getCanvasMaskBase64 = (): string | null => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return null;

    // Build a black-background mask at original image size
    const offscreen = document.createElement('canvas');
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const ctx = offscreen.getContext('2d')!;
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);
    ctx.drawImage(canvas, 0, 0);
    return offscreen.toDataURL('image/png');
  };

  const handleSubmitCorrection = async () => {
    if (!uploadedImage) return;
    const maskB64 = getCanvasMaskBase64();
    if (!maskB64) return;

    setIsTraining(true);
    setTrainingStatus('Sending correction…');
    setTrainingSuccess(null);

    try {
      const res = await fetch('/api/train-on-pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: uploadedImage, mask: maskB64, steps: 50 }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || json.message || `HTTP ${res.status}`);
      }

      if (json.status === 'training_started') {
        setTrainingStatus('Fine-tuning in background… (~30 s)');
        setTrainingSuccess(true);
      } else if (json.status === 'pair_saved_no_weights') {
        setTrainingStatus('Pair saved — fine-tuning queued (load weights to activate)');
        setTrainingSuccess(true);
      } else {
        setTrainingStatus('Correction submitted.');
        setTrainingSuccess(true);
      }
    } catch (err: any) {
      setTrainingStatus(err.message || 'Submission failed.');
      setTrainingSuccess(false);
    } finally {
      setIsTraining(false);
    }
  };

  // ---------- Image display ----------
  const displayImage = () => {
    if (!result) return uploadedImage;
    switch (viewMode) {
      case 'overlay':
        return result.overlay_image;
      case 'skeleton':
        return result.skeleton_image;
      case 'mask':
        return result.road_mask;
      case 'original':
        return uploadedImage;
      case 'fixed_combined':
        return fixedResult ? fixedResult.combined_overlay : result.overlay_image;
      case 'fixed_skeleton':
        return fixedResult ? (fixedResult.fixed_overlay || fixedResult.skeleton_fixed) : result.skeleton_image;
      default:
        return result.overlay_image;
    }
  };

  const getDownloadTarget = (): { url: string; name: string } | null => {
    if (!result || !fileName) return null;
    const base = fileName.replace(/\.[^.]+$/, '');
    switch (viewMode) {
      case 'overlay':
        return { url: result.overlay_image, name: `${base}_road_skeleton_overlay.png` };
      case 'skeleton':
        return { url: result.skeleton_image, name: `${base}_road_skeleton.png` };
      case 'mask':
        return { url: result.road_mask, name: `${base}_road_mask.png` };
      case 'fixed_combined':
        return fixedResult ? { url: fixedResult.combined_overlay, name: `${base}_road_skeleton_fixed_overlay.png` } : null;
      case 'fixed_skeleton':
        return fixedResult ? { url: fixedResult.fixed_overlay || fixedResult.skeleton_fixed, name: `${base}_road_skeleton_fixed.png` } : null;
      default:
        return uploadedImage
          ? { url: uploadedImage, name: `${base}_original.png` }
          : null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Status banner */}
      {deeplabStatus && (
        <div
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            deeplabStatus.configured
              ? deeplabStatus.weights_loaded
                ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300'
                : 'border-amber-900/50 bg-amber-950/20 text-amber-300'
              : 'border-rose-900/50 bg-rose-950/20 text-rose-300'
          }`}
        >
          {deeplabStatus.configured ? (
            deeplabStatus.weights_loaded ? (
              <CheckCircle className="h-5 w-5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            )
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-medium">{deeplabStatus.message}</p>
            {deeplabStatus.configured && deeplabStatus.device && (
              <p className="text-xs opacity-70 mt-0.5">Device: {deeplabStatus.device}</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left panel — controls */}
        <div className="lg:col-span-1 space-y-4">
          {/* Upload zone */}
          {!uploadedImage && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`relative rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
                dragActive
                  ? 'border-blue-500 bg-blue-950/20'
                  : 'border-slate-700 bg-slate-900/40 hover:border-slate-600'
              }`}
            >
              <Upload className="h-10 w-10 mx-auto text-slate-500 mb-4" />
              <p className="text-white font-medium mb-1">Upload satellite image</p>
              <p className="text-slate-500 text-sm mb-4">
                Drag &amp; drop or click to select JPEG, PNG, TIFF, WebP
              </p>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium cursor-pointer transition-colors">
                <ImageIcon className="h-4 w-4" />
                Choose file
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                  }}
                />
              </label>
            </div>
          )}

          {/* Threshold controls + reprocess */}
          {uploadedImage && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  <Sliders className="h-4 w-4 text-blue-400" />
                  Threshold
                </div>
                <div className="flex rounded-lg overflow-hidden border border-slate-700 text-xs">
                  <button
                    onClick={() => { setThresholdMode('auto'); if (result && result.optimal_threshold) setThreshold(result.optimal_threshold); }}
                    className={`px-3 py-1.5 transition-colors ${
                      thresholdMode === 'auto'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => setThresholdMode('manual')}
                    className={`px-3 py-1.5 transition-colors ${
                      thresholdMode === 'manual'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>
              {thresholdMode === 'auto' && result && (
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Optimal threshold</span>
                  <span className="text-blue-400 font-mono">{result.optimal_threshold.toFixed(2)}</span>
                </div>
              )}
              {thresholdMode === 'manual' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Threshold value</span>
                    <span className="text-blue-400 font-mono">{threshold.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={threshold}
                    onChange={(e) => setThreshold(parseFloat(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>0.00</span>
                    <span>1.00</span>
                  </div>
                </div>
              )}
              <button
                onClick={handleReprocess}
                disabled={isProcessing}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Scan className="h-4 w-4" />
                )}
                {isProcessing ? 'Processing…' : 'Re-run detection'}
              </button>
            </div>
          )}

          {/* View mode */}
          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Layers className="h-4 w-4 text-blue-400" />
                View mode
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'overlay', label: 'Skeleton overlay' },
                    { id: 'skeleton', label: 'Skeleton only' },
                    { id: 'mask', label: 'Binary mask' },
                    { id: 'original', label: 'Original' },
                    ...(fixedResult ? [
                      { id: 'fixed_combined', label: 'Fixed overlay' },
                      { id: 'fixed_skeleton', label: 'Fixed skeleton' }
                    ] : [])
                  ] as { id: ViewMode; label: string }[]
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => setViewMode(id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      viewMode === id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Topology Recovery (Fix breaks) */}
          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Workflow className="h-4 w-4 text-blue-400" />
                Topology Recovery
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Run shortest-path gap filling on the centerline skeleton. Auto-connected segments will be highlighted in yellow, and remaining broken segments will be highlighted in red.
              </p>
              <button
                onClick={handleFixBreaks}
                disabled={isFixing || isProcessing}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {isFixing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Workflow className="h-4 w-4" />
                )}
                {isFixing ? 'Fixing breaks…' : 'Fix breaks'}
              </button>

              {fixedResult && (
                <div className="border-t border-slate-800/80 pt-3 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Breaks before</span>
                    <span className="text-rose-400 font-mono font-bold">{fixedResult.breaks_before}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Breaks after</span>
                    <span className="text-emerald-400 font-mono font-bold">{fixedResult.breaks_after}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Resolved gaps</span>
                    <span className="text-blue-400 font-mono font-bold">
                      {Math.max(0, fixedResult.breaks_before - fixedResult.breaks_after)}
                    </span>
                  </div>

                  {/* Color legend */}
                  <div className="pt-2 border-t border-slate-800/60 space-y-1">
                    <p className="text-slate-500 text-[10px] uppercase tracking-wider font-semibold mb-1.5">Overlay legend</p>
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-3 h-3 rounded-sm flex-shrink-0" style={{ background: '#00ff64' }} />
                      <span className="text-slate-400 text-[11px]">Existing skeleton</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-3 h-3 rounded-sm flex-shrink-0" style={{ background: '#ffff00' }} />
                      <span className="text-slate-400 text-[11px]">Auto-connected segments</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-3 h-3 rounded-full flex-shrink-0" style={{ background: '#ff0000' }} />
                      <span className="text-slate-400 text-[11px]">Remaining break endpoints</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Criticality Analysis */}
          {result && graphData && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Activity className="h-4 w-4 text-rose-400" />
                Criticality Analysis
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Identify key structural bottlenecks and critical roads in the extracted network graph using edge betweenness centrality calculations.
              </p>
              
              {graphData.nodes.length > 300 && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg border border-amber-900/30 bg-amber-950/10 text-amber-400 text-[11px] leading-relaxed">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Large network ({graphData.nodes.length} nodes). Analysis will use sampling to approximate centrality scores quickly.</span>
                </div>
              )}

              <button
                onClick={handleAnalyzeCriticality}
                disabled={isAnalyzingCriticality || isProcessing}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {isAnalyzingCriticality ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Activity className="h-4 w-4" />
                )}
                {isAnalyzingCriticality ? 'Analyzing...' : 'Analyze Critical Roads'}
              </button>

              {criticalityResult && (
                <div className="border-t border-slate-800/80 pt-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-slate-400 text-xs font-semibold uppercase tracking-wider">Top Critical Roads</p>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={highlightCritical}
                        onChange={(e) => setHighlightCritical(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-800 accent-blue-500"
                      />
                      Show overlay
                    </label>
                  </div>

                  {criticalityResult.length === 0 ? (
                    <p className="text-slate-500 text-xs italic">No edges available to analyze.</p>
                  ) : (
                    <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                      {criticalityResult.map((road) => {
                        const badgeColor =
                          road.risk === 'HIGH'
                            ? 'bg-rose-950/40 text-rose-400 border border-rose-900/40'
                            : road.risk === 'MEDIUM'
                            ? 'bg-amber-950/40 text-amber-400 border border-amber-900/40'
                            : 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/40';

                        return (
                          <div
                            key={road.road_id}
                            className="flex items-center justify-between p-2 rounded bg-slate-950/50 hover:bg-slate-900/60 border border-slate-800/50 transition-colors text-xs"
                          >
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-slate-300">Road: {road.road_id}</span>
                              <span className="text-[10px] text-slate-500">Risk Score: {Math.round(road.score * 100)}%</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${badgeColor}`}>
                              {road.risk}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Download */}
          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Download className="h-4 w-4 text-blue-400" />
                Download
              </div>
              <div className="space-y-2">
                <button
                  onClick={() => downloadDataUrl(result.overlay_image, `${fileName?.replace(/\.[^.]+$/, '')}_road_skeleton_overlay.png`)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Skeleton overlay
                </button>
                <button
                  onClick={() => downloadDataUrl(result.skeleton_image, `${fileName?.replace(/\.[^.]+$/, '')}_road_skeleton.png`)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Skeleton only
                </button>
                <button
                  onClick={() => downloadDataUrl(result.road_mask, `${fileName?.replace(/\.[^.]+$/, '')}_road_mask.png`)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Binary mask
                </button>
                {fixedResult && (
                  <>
                    <button
                      onClick={() => downloadDataUrl(fixedResult.combined_overlay, `${fileName?.replace(/\.[^.]+$/, '')}_fixed_overlay.png`)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white text-sm font-medium transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      Fixed overlay
                    </button>
                    <button
                      onClick={() => downloadDataUrl(fixedResult.fixed_overlay || fixedResult.skeleton_fixed, `${fileName?.replace(/\.[^.]+$/, '')}_fixed_skeleton.png`)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-800 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      Fixed skeleton
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Metrics */}
          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3 text-sm">
              <p className="font-medium text-white mb-1">Analysis metrics</p>

              <div className="flex justify-between text-slate-400">
                <span>Road coverage</span>
                <span className="text-white font-mono">{result.road_coverage_percentage}%</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Skeleton breaks</span>
                <span className="text-white font-mono">{result.breaks_count}</span>
              </div>

              {/* Total road length */}
              <div className="flex justify-between items-center text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Ruler className="h-3.5 w-3.5 text-blue-400/70" />
                  Total road length
                </span>
                <span className="text-white font-mono">
                  {result.total_road_length_m != null
                    ? `${result.total_road_length_m.toLocaleString()} m`
                    : '—'}
                </span>
              </div>

              {/* Intersections */}
              <div className="flex justify-between items-center text-slate-400">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-blue-400/70" />
                  Intersections
                </span>
                <span className="text-white font-mono">
                  {result.intersection_count != null ? result.intersection_count : '—'}
                </span>
              </div>

              {/* Confidence score */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-blue-400/70" />
                    Confidence score
                  </span>
                </div>
                {result.confidence_score != null ? (
                  <ConfidenceBar score={result.confidence_score} />
                ) : (
                  <span className="text-white font-mono text-xs">—</span>
                )}
              </div>

              <div className="border-t border-slate-800/60 pt-2 flex justify-between text-slate-400">
                <span>Processing time</span>
                <span className="text-white font-mono">{result.processing_time_ms} ms</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Resolution</span>
                <span className="text-white font-mono">{result.model_parameters.resolution}</span>
              </div>
              <p className="text-[10px] text-slate-600 pt-0.5">
                * Road length estimated at 0.5 m/px (standard 50 cm GSD satellite imagery)
              </p>
            </div>
          )}

          {/* ── Correction Panel ── */}
          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  <Pencil className="h-4 w-4 text-violet-400" />
                  Prediction Correction
                </div>
                {correctionVote && (
                  <button
                    onClick={() => { setCorrectionVote(null); setTrainingStatus(null); setTrainingSuccess(null); resetCanvas(); }}
                    className="text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Approve or reject the current prediction. If rejected, draw your corrected road mask directly over the image — submission will automatically call <code className="text-violet-400 bg-violet-950/30 px-1 rounded text-[10px]">train_on_new_pair()</code> in the background.
              </p>

              {/* Approve / Reject toggle */}
              {!correctionVote && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { setCorrectionVote('approved'); setTrainingStatus(null); setTrainingSuccess(null); }}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-900/40 border border-emerald-800/50 hover:bg-emerald-900/70 text-emerald-400 text-sm font-medium transition-all"
                  >
                    <ThumbsUp className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    onClick={() => {
                      setCorrectionVote('rejected');
                      setTrainingStatus(null);
                      setTrainingSuccess(null);
                      // init canvas after a tick so ref is mounted
                      setTimeout(initCanvas, 50);
                    }}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-rose-900/40 border border-rose-800/50 hover:bg-rose-900/70 text-rose-400 text-sm font-medium transition-all"
                  >
                    <ThumbsDown className="h-4 w-4" />
                    Reject
                  </button>
                </div>
              )}

              {/* Approved state */}
              {correctionVote === 'approved' && (
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-900/30 border border-emerald-800/40 text-emerald-400 text-sm">
                  <CheckCircle className="h-4 w-4 shrink-0" />
                  <span>Prediction approved — no correction needed.</span>
                </div>
              )}

              {/* Rejected state: canvas drawing tools + canvas */}
              {correctionVote === 'rejected' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-900/20 border border-rose-800/30 text-rose-400 text-xs">
                    <ThumbsDown className="h-3.5 w-3.5 shrink-0" />
                    <span>Draw your corrected road mask below — white strokes = road pixels</span>
                  </div>

                  {/* Brush controls */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setIsErasing(false)}
                      title="Draw"
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        !isErasing
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                      }`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Draw
                    </button>
                    <button
                      onClick={() => setIsErasing(true)}
                      title="Erase"
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        isErasing
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                      }`}
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      Erase
                    </button>
                    <button
                      onClick={clearCanvas}
                      title="Clear"
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-400 hover:bg-slate-700 transition-colors ml-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </div>

                  {/* Brush size */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>Brush size</span>
                      <span className="font-mono text-slate-300">{brushSize}px</span>
                    </div>
                    <input
                      type="range"
                      min="2"
                      max="40"
                      step="1"
                      value={brushSize}
                      onChange={(e) => setBrushSize(parseInt(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </div>

                  {/* Canvas hint */}
                  <p className="text-[10px] text-slate-500 text-center">
                    The canvas is overlaid on the result image — draw directly over the roads.
                  </p>

                  {/* Submit */}
                  <button
                    onClick={handleSubmitCorrection}
                    disabled={isTraining}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                  >
                    {isTraining ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {isTraining ? 'Submitting…' : 'Submit Correction'}
                  </button>

                  {/* Training status */}
                  {trainingStatus && (
                    <div
                      className={`flex items-start gap-2 px-3 py-2.5 rounded-lg text-xs border ${
                        trainingSuccess === true
                          ? 'bg-violet-900/20 border-violet-800/40 text-violet-300'
                          : trainingSuccess === false
                          ? 'bg-rose-900/20 border-rose-800/40 text-rose-300'
                          : 'bg-slate-800/60 border-slate-700 text-slate-300'
                      }`}
                    >
                      {trainingSuccess === true ? (
                        <CheckCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-violet-400" />
                      ) : trainingSuccess === false ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-400" />
                      ) : (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 mt-0.5 animate-spin" />
                      )}
                      {trainingStatus}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {uploadedImage && (
            <button
              onClick={handleReset}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white hover:border-slate-600 text-sm transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Upload new image
            </button>
          )}
        </div>

        {/* Right panel — image display */}
        <div className="lg:col-span-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/30 overflow-hidden min-h-[400px] flex items-center justify-center relative">
            {isProcessing && (
              <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center z-10 gap-3">
                <Loader2 className="h-10 w-10 text-blue-400 animate-spin" />
                <p className="text-white text-sm font-medium">Running DeepLabV3+ segmentation…</p>
                <p className="text-slate-400 text-xs">Detecting roads and extracting skeleton</p>
              </div>
            )}

            {error && !isProcessing && (
              <div className="p-8 text-center">
                <AlertTriangle className="h-10 w-10 text-rose-400 mx-auto mb-3" />
                <p className="text-rose-300 text-sm">{error}</p>
              </div>
            )}

            {!uploadedImage && !error && (
              <div className="p-8 text-center text-slate-600">
                <Scan className="h-16 w-16 mx-auto mb-4 opacity-30" />
                <p className="text-sm">Upload a satellite image to extract road skeletons</p>
              </div>
            )}

            {/* Main image + correction canvas overlay */}
            {displayImage() && !error && (
              <div className="relative w-full h-full flex items-center justify-center">
                <img
                  ref={imgRef}
                  src={displayImage()!}
                  alt="Road extraction result"
                  className="max-w-full max-h-[70vh] object-contain"
                  onLoad={handleImageLoad}
                />
                {highlightCritical && criticalityResult && imgDims && (
                  <svg
                    className="absolute pointer-events-none"
                    style={{
                      width: imgDims.w,
                      height: imgDims.h,
                    }}
                    viewBox={`0 0 ${imgDims.w} ${imgDims.h}`}
                  >
                    {criticalityResult.map((road) => {
                      const [[y1, x1], [y2, x2]] = road.coordinates;
                      
                      const scaleX = imgDims.w / imgDims.nw;
                      const scaleY = imgDims.h / imgDims.nh;
                      
                      const rx1 = x1 * scaleX;
                      const ry1 = y1 * scaleY;
                      const rx2 = x2 * scaleX;
                      const ry2 = y2 * scaleY;
                      
                      const strokeColor = road.risk === 'HIGH' ? '#f97316' : '#eab308'; // Orange/Red for HIGH, Yellow for MEDIUM
                      const strokeWidth = road.risk === 'HIGH' ? 4 : 2;
                      const strokeDash = road.risk === 'HIGH' ? 'none' : '4 4';
                      
                      return (
                        <g key={road.road_id}>
                          {/* Glow overlay */}
                          <line
                            x1={rx1}
                            y1={ry1}
                            x2={rx2}
                            y2={ry2}
                            stroke={strokeColor}
                            strokeWidth={strokeWidth + 4}
                            strokeLinecap="round"
                            opacity={0.35}
                          />
                          <line
                            x1={rx1}
                            y1={ry1}
                            x2={rx2}
                            y2={ry2}
                            stroke={strokeColor}
                            strokeWidth={strokeWidth}
                            strokeLinecap="round"
                            strokeDasharray={strokeDash}
                            opacity={0.9}
                          />
                        </g>
                      );
                    })}
                  </svg>
                )}
                {/* Canvas for correction drawing — only shown when in rejected state */}
                {correctionVote === 'rejected' && (
                  <canvas
                    ref={canvasRef}
                    className="absolute cursor-crosshair"
                    style={{
                      opacity: 0.72,
                      width: canvasSize ? canvasSize.w : 0,
                      height: canvasSize ? canvasSize.h : 0,
                      pointerEvents: canvasSize ? 'auto' : 'none',
                    }}
                    onMouseDown={handleCanvasMouseDown}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseUp={handleCanvasMouseUp}
                    onMouseLeave={handleCanvasMouseUp}
                  />
                )}
              </div>
            )}
          </div>

          {result && fileName && (
            <p className="text-xs text-slate-600 mt-2 font-mono truncate">
              {fileName} — {viewMode} view
              {correctionVote === 'rejected' && (
                <span className="ml-3 text-violet-400 animate-pulse">● Drawing mode active</span>
              )}
              {getDownloadTarget() && (
                <button
                  onClick={() => {
                    const target = getDownloadTarget();
                    if (target) downloadDataUrl(target.url, target.name);
                  }}
                  className="ml-3 text-blue-400 hover:text-blue-300"
                >
                  Download current view
                </button>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

