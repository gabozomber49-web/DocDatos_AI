export interface PdfPageContent {
  pageNumber: number;
  text: string;
  charCount: number;
  wordCount: number;
}

export interface CsvTopValue {
  value: string;
  count: number;
}

export interface CsvColumnSummary {
  name: string;
  type: 'numeric' | 'text';
  nonNullCount: number;
  nullCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  sum?: number;
  topValues?: CsvTopValue[];
}

export interface ExtractedDocument {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'csv';
  fileSizeBytes: number;
  extractedAt: string;
  contextText: string;
  truncated?: boolean;
  pdf?: {
    totalPages: number;
    totalWords: number;
    pages: PdfPageContent[];
  };
  csv?: {
    rowCount: number;
    columnCount: number;
    headers: string[];
    columns: CsvColumnSummary[];
    previewRows: Record<string, string | number | null>[];
    statisticalMarkdown: string;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  isError?: boolean;
}

export interface StreamlitBundle {
  appPy: string;
  requirementsTxt: string;
  envExample: string;
}
