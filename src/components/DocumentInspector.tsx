import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ExtractedDocument } from '../types';
import {
  buildTranscriptExport,
  formatBytes,
  stripExtension,
  triggerFileDownload,
} from '../utils/download';
import { DocumentChart } from './DocumentChart';
import { PdfPageCanvas } from './PdfPageCanvas';

interface DocumentInspectorProps {
  document: ExtractedDocument | null;
  pdfBytes: Uint8Array | null;
  isExpandedPdf: boolean;
  onToggleExpandedPdf: () => void;
  isExtracting: boolean;
  extractError: string | null;
  onUploadFile: (file: File) => void;
  onLoadSample: (type: 'csv' | 'pdf') => void;
  activeTab: 'summary' | 'table' | 'chart' | 'raw';
  onTabChange: (tab: 'summary' | 'table' | 'chart' | 'raw') => void;
  uploadInputRef?: React.RefObject<HTMLInputElement | null>;
}

function formatStat(val: number | undefined): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  if (Number.isInteger(val)) return val.toLocaleString('es-ES');
  return val.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function DocumentInspector({
  document,
  pdfBytes,
  isExpandedPdf,
  onToggleExpandedPdf,
  isExtracting,
  extractError,
  onUploadFile,
  onLoadSample,
  activeTab,
  onTabChange,
  uploadInputRef,
}: DocumentInspectorProps) {
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = uploadInputRef ?? internalInputRef;

  const [isDragging, setIsDragging] = useState(false);
  const [selectedPage, setSelectedPage] = useState(1);
  const [pdfViewMode, setPdfViewMode] = useState<'both' | 'pdf' | 'text'>('both');
  const [pdfZoom, setPdfZoom] = useState(1);
  const [rawSearch, setRawSearch] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const matchRefs = useRef<(HTMLElement | null)[]>([]);

  const trimmedQuery = rawSearch.trim();

  const rawTextParts = useMemo(() => {
    const text = document?.contextText ?? '';
    if (!trimmedQuery || !text) {
      return { segments: [text], matchCount: 0 };
    }
    const regex = new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi');
    const segments = text.split(regex);
    let matchCount = 0;
    for (let i = 1; i < segments.length; i += 2) {
      matchCount += 1;
    }
    return { segments, matchCount };
  }, [document?.contextText, trimmedQuery]);

  useEffect(() => {
    setActiveMatchIndex(0);
    matchRefs.current = [];
  }, [trimmedQuery, document?.id]);

  useEffect(() => {
    if (activeTab !== 'raw' || rawTextParts.matchCount === 0) return;
    const target = matchRefs.current[activeMatchIndex];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeMatchIndex, activeTab, rawTextParts.matchCount]);

  const jumpToMatch = (direction: 1 | -1) => {
    if (rawTextParts.matchCount === 0) return;
    setActiveMatchIndex(
      (prev) =>
        (prev + direction + rawTextParts.matchCount) % rawTextParts.matchCount
    );
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSelectedPage(1);
    onUploadFile(files[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const currentPageData =
    document?.pdf?.pages.find((p) => p.pageNumber === selectedPage) ??
    document?.pdf?.pages[0];

  const numericCols =
    document?.csv?.columns.filter((c) => c.type === 'numeric') ?? [];
  const textCols =
    document?.csv?.columns.filter((c) => c.type === 'text') ?? [];

  return (
    <aside className="bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col lg:h-[calc(100vh-3.5rem)]">
      {/* Upload Dropzone */}
      <div className="p-5 border-b border-slate-200">
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.pdf,text/csv,application/pdf"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
            isDragging
              ? 'border-teal-700 bg-teal-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
          }`}
        >
          <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700">
            <Upload className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">
            {isExtracting
              ? 'Procesando archivo...'
              : 'Arrastra un archivo .csv o .pdf'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            O haz clic para seleccionarlo desde tu equipo (máx. 20 MB)
          </p>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">Probar con ejemplo:</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedPage(1);
                onLoadSample('csv');
              }}
              disabled={isExtracting}
              className="font-medium text-teal-700 hover:text-teal-800 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Reporte ventas (.csv)
            </button>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedPage(1);
                onLoadSample('pdf');
              }}
              disabled={isExtracting}
              className="font-medium text-teal-700 hover:text-teal-800 hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Catálogo servicios (.pdf)
            </button>
          </div>
        </div>

        {extractError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{extractError}</span>
          </div>
        )}
      </div>

      {/* Extracted Content Inspector */}
      {!document ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500">
          <FileText className="h-8 w-8 text-slate-300 mb-3" />
          <p className="text-sm font-medium text-slate-700">
            Ningún archivo cargado todavía
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-xs leading-relaxed">
            Al subir un PDF verás su texto extraído página por página. Al subir
            un CSV verás el resumen estadístico y tabular de sus columnas.
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* File Metadata (Zero-pill unboxed typography) */}
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                {document.fileType === 'csv' ? (
                  <FileSpreadsheet className="h-4 w-4 text-teal-700 shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 text-teal-700 shrink-0" />
                )}
                <h2
                  className="text-sm font-semibold text-slate-900 truncate"
                  title={document.fileName}
                >
                  {document.fileName}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      buildTranscriptExport(document, 'txt'),
                      `transcripcion_${stripExtension(document.fileName)}.txt`,
                      'text/plain'
                    )
                  }
                  title="Exportar transcripción completa en .txt"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3 w-3" />
                  <span>.txt</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      buildTranscriptExport(document, 'md'),
                      `transcripcion_${stripExtension(document.fileName)}.md`,
                      'text/markdown'
                    )
                  }
                  title="Exportar transcripción completa en Markdown"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3 w-3" />
                  <span>.md</span>
                </button>
              </div>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
              <span>{document.fileType.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              {document.fileType === 'csv' && document.csv ? (
                <>
                  <span>{document.csv.rowCount.toLocaleString('es-ES')} filas</span>
                  <span aria-hidden="true">·</span>
                  <span>{document.csv.columnCount} columnas</span>
                </>
              ) : document.pdf ? (
                <>
                  <span>{document.pdf.totalPages} páginas</span>
                  <span aria-hidden="true">·</span>
                  <span>{document.pdf.totalWords.toLocaleString('es-ES')} palabras</span>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <span>{formatBytes(document.fileSizeBytes)}</span>
            </div>

            {/* Interactive Segmented Control */}
            <div className="mt-3 flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => onTabChange('summary')}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'summary'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {document.fileType === 'csv' ? 'Resumen' : 'Por página'}
              </button>
              {document.fileType === 'csv' && (
                <button
                  type="button"
                  onClick={() => onTabChange('table')}
                  className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tabla
                </button>
              )}
              <button
                type="button"
                onClick={() => onTabChange('chart')}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'chart'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gráfico
              </button>
              <button
                type="button"
                onClick={() => onTabChange('raw')}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'raw'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Texto sin formato
              </button>
            </div>
          </div>

          {/* Inspector Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'chart' ? (
              <DocumentChart
                document={document}
                selectedPdfPage={selectedPage}
                onSelectPdfPage={(pageNum) => {
                  setSelectedPage(pageNum);
                  onTabChange('summary');
                }}
              />
            ) : activeTab === 'raw' ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="relative flex items-center">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      type="text"
                      value={rawSearch}
                      onChange={(e) => setRawSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          jumpToMatch(e.shiftKey ? -1 : 1);
                        }
                      }}
                      placeholder="Buscar palabras clave en el documento..."
                      aria-label="Buscar palabras clave en el texto extraído"
                      className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                    {rawSearch && (
                      <button
                        type="button"
                        onClick={() => setRawSearch('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {trimmedQuery ? (
                        <span className="tabular-nums">
                          {rawTextParts.matchCount === 0
                            ? 'Sin coincidencias'
                            : `${activeMatchIndex + 1} de ${rawTextParts.matchCount} ${
                                rawTextParts.matchCount === 1
                                  ? 'coincidencia'
                                  : 'coincidencias'
                              }`}
                        </span>
                      ) : (
                        'Texto exacto enviado como contexto a Gemini'
                      )}
                    </span>

                    {trimmedQuery && rawTextParts.matchCount > 0 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => jumpToMatch(-1)}
                          aria-label="Coincidencia anterior"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToMatch(1)}
                          aria-label="Siguiente coincidencia"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <pre className="text-xs font-mono leading-relaxed text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5 whitespace-pre-wrap break-words">
                  {trimmedQuery && rawTextParts.matchCount > 0
                    ? rawTextParts.segments.map((segment, index) => {
                        const isMatch = index % 2 === 1;
                        if (!isMatch) {
                          return <span key={index}>{segment}</span>;
                        }
                        const matchIdx = (index - 1) / 2;
                        const isActive = matchIdx === activeMatchIndex;
                        return (
                          <mark
                            key={index}
                            ref={(el) => {
                              matchRefs.current[matchIdx] = el;
                            }}
                            className={
                              isActive
                                ? 'bg-teal-700 text-white rounded-xs px-0.5'
                                : 'bg-amber-200 text-slate-900 rounded-xs px-0.5'
                            }
                          >
                            {segment}
                          </mark>
                        );
                      })
                    : document.contextText}
                </pre>
              </div>
            ) : document.fileType === 'pdf' && document.pdf ? (
              <div className="space-y-4">
                {/* Page navigation & synchronized viewer controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={selectedPage <= 1}
                      onClick={() => setSelectedPage((p) => Math.max(1, p - 1))}
                      aria-label="Página anterior"
                      className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex flex-wrap items-center gap-1">
                      {document.pdf.pages.map((p) => (
                        <button
                          key={p.pageNumber}
                          type="button"
                          onClick={() => setSelectedPage(p.pageNumber)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors tabular-nums whitespace-nowrap shrink-0 ${
                            (currentPageData?.pageNumber ?? 1) === p.pageNumber
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          Pág. {p.pageNumber}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={selectedPage >= document.pdf.totalPages}
                      onClick={() =>
                        setSelectedPage((p) =>
                          Math.min(document.pdf!.totalPages, p + 1)
                        )
                      }
                      aria-label="Página siguiente"
                      className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {pdfBytes && (
                    <button
                      type="button"
                      onClick={onToggleExpandedPdf}
                      className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        isExpandedPdf
                          ? 'border-teal-700 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Columns2 className="h-3.5 w-3.5" />
                      <span>{isExpandedPdf ? 'Vista compacta' : 'Vista doble'}</span>
                    </button>
                  )}
                </div>

                {/* Display mode & zoom toolbar */}
                {pdfBytes && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                      <button
                        type="button"
                        onClick={() => setPdfViewMode('both')}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          pdfViewMode === 'both'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Visor + Texto
                      </button>
                      <button
                        type="button"
                        onClick={() => setPdfViewMode('pdf')}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          pdfViewMode === 'pdf'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Solo visor
                      </button>
                      <button
                        type="button"
                        onClick={() => setPdfViewMode('text')}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                          pdfViewMode === 'text'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Solo texto
                      </button>
                    </div>

                    {pdfViewMode !== 'text' && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPdfZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))
                          }
                          aria-label="Alejar página"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <ZoomOut className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdfZoom(1)}
                          className="px-2 py-0.5 text-xs font-mono tabular-nums text-slate-600 hover:text-slate-900"
                          title="Restablecer zoom"
                        >
                          {Math.round(pdfZoom * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPdfZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))
                          }
                          aria-label="Acercar página"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Synchronized Original PDF + Extracted Text Grid */}
                {currentPageData && (
                  <div
                    className={`grid gap-4 ${
                      isExpandedPdf && pdfBytes && pdfViewMode === 'both'
                        ? 'grid-cols-1 lg:grid-cols-2 items-start'
                        : 'grid-cols-1'
                    }`}
                  >
                    {pdfBytes && pdfViewMode !== 'text' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                          <span className="font-medium text-slate-700">
                            Documento original · Pág. {currentPageData.pageNumber}
                          </span>
                          <span>
                            {currentPageData.pageNumber} / {document.pdf.totalPages}
                          </span>
                        </div>
                        <PdfPageCanvas
                          pdfBytes={pdfBytes}
                          pageNumber={currentPageData.pageNumber}
                          zoom={pdfZoom}
                        />
                      </div>
                    )}

                    {(!pdfBytes || pdfViewMode !== 'pdf') && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                          <span className="font-medium text-slate-700">
                            Texto extraído · Pág. {currentPageData.pageNumber}
                          </span>
                          <span>
                            {currentPageData.wordCount} palabras ·{' '}
                            {currentPageData.charCount} caracteres
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs font-mono leading-relaxed text-slate-800 whitespace-pre-wrap">
                          {currentPageData.text}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : document.fileType === 'csv' && document.csv ? (
              activeTab === 'table' ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 tabular-nums">
                    Mostrando {document.csv.previewRows.length} de{' '}
                    {document.csv.rowCount} filas
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="min-w-full divide-y divide-slate-200 text-xs tabular-nums">
                      <thead className="bg-slate-50">
                        <tr>
                          {document.csv.headers.map((header) => (
                            <th
                              key={header}
                              className="px-3 py-2 text-left font-semibold text-slate-700 whitespace-nowrap"
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {document.csv.previewRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            {document.csv!.headers.map((header) => (
                              <td
                                key={header}
                                className="px-3 py-2 text-slate-700 whitespace-nowrap"
                              >
                                {row[header] !== null ? String(row[header]) : '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {numericCols.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        Columnas numéricas
                      </h3>
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="min-w-full divide-y divide-slate-200 text-xs tabular-nums">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="px-2.5 py-2 text-left font-semibold text-slate-700">
                                Columna
                              </th>
                              <th className="px-2.5 py-2 text-right font-semibold text-slate-700">
                                Suma
                              </th>
                              <th className="px-2.5 py-2 text-right font-semibold text-slate-700">
                                Prom.
                              </th>
                              <th className="px-2.5 py-2 text-right font-semibold text-slate-700">
                                Mín.
                              </th>
                              <th className="px-2.5 py-2 text-right font-semibold text-slate-700">
                                Máx.
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {numericCols.map((col) => (
                              <tr key={col.name} className="hover:bg-slate-50">
                                <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                                  {col.name}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                  {formatStat(col.sum)}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                  {formatStat(col.mean)}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                  {formatStat(col.min)}
                                </td>
                                <td className="px-2.5 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                  {formatStat(col.max)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {textCols.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-2">
                        Columnas categóricas y fechas
                      </h3>
                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {textCols.map((col) => (
                          <div key={col.name} className="p-3 bg-white">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-900">
                                {col.name}
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {col.uniqueCount} únicos · {col.nullCount} nulos
                              </span>
                            </div>
                            {col.topValues && col.topValues.length > 0 && (
                              <p className="mt-1 text-xs text-slate-600">
                                Frecuentes:{' '}
                                {col.topValues
                                  .slice(0, 3)
                                  .map((v) => `${v.value} (${v.count})`)
                                  .join(', ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : null}
          </div>
        </div>
      )}
    </aside>
  );
}
