import React, { createContext, useContext, useState, ReactNode } from 'react';
import { GraphData } from '../utils/graphUtils';

export interface AnalysisResults {
  nodeRisk: Array<{
    nodeId: string;
    betweenness: number;
    degree: number;
    closeness: number;
    risk: 'Critical' | 'Medium' | 'Low';
  }>;
  edgeBetweenness: Map<string, number>;
  connectivityScore: number;
  components: number;
  degreeDist: Map<number, number>;
}

export interface SimulationResults {
  removedNodes: string[];
  beforeConnectivity: number;
  afterConnectivity: number;
  delta: number;
  affectedPaths: Array<{ source: string; target: string; broken: boolean }>;
  disconnectedComponents?: number;
  nodeComponents?: Record<string, number>;
}

interface GraphContextType {
  graphData: GraphData | null;
  setGraphData: (data: GraphData | null) => void;
  analysisResults: AnalysisResults | null;
  setAnalysisResults: (results: AnalysisResults | null) => void;
  simulationResults: SimulationResults | null;
  setSimulationResults: (results: SimulationResults | null) => void;
  uploadedImage: string | null;
  setUploadedImage: (img: string | null) => void;
  segmentationResult: any;
  setSegmentationResult: (result: any) => void;
  imagesProcessedCount: number;
  setImagesProcessedCount: React.Dispatch<React.SetStateAction<number>>;
}

const GraphContext = createContext<GraphContextType | null>(null);

export function GraphProvider({ children }: { children: ReactNode }) {
  const [graphData, setGraphData] = useState<GraphData | null>(null);
  const [analysisResults, setAnalysisResults] = useState<AnalysisResults | null>(null);
  const [simulationResults, setSimulationResults] = useState<SimulationResults | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [segmentationResult, setSegmentationResult] = useState<any>(null);
  const [imagesProcessedCount, setImagesProcessedCount] = useState<number>(0);

  return (
    <GraphContext.Provider
      value={{
        graphData,
        setGraphData,
        analysisResults,
        setAnalysisResults,
        simulationResults,
        setSimulationResults,
        uploadedImage,
        setUploadedImage,
        segmentationResult,
        setSegmentationResult,
        imagesProcessedCount,
        setImagesProcessedCount,
      }}
    >
      {children}
    </GraphContext.Provider>
  );
}

export function useGraph(): GraphContextType {
  const ctx = useContext(GraphContext);
  if (!ctx) throw new Error('useGraph must be used within GraphProvider');
  return ctx;
}
