export interface RequirementItem {
  id: string; // e.g., "FR-1.1"
  title: string;
  description: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Draft' | 'Approved' | 'Implemented' | 'In Review';
  verificationMethod: string;
}

export interface CodeStub {
  title: string;
  language: string;
  filename: string;
  description: string;
  code: string;
}

export interface PayloadDoc {
  format: string; // e.g., "HDF5", "JSON", "GeoPackage (.gpkg)"
  schema: string;
  example?: string;
}

export interface FunctionalModule {
  id: number; // 1 to 6
  key: string; // "ingestion", etc.
  title: string;
  subtitle: string;
  description: string;
  inputPayload: PayloadDoc;
  outputPayload: PayloadDoc;
  requirements: RequirementItem[];
  codeStub: CodeStub;
}
