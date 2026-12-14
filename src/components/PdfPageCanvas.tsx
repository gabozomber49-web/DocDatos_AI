import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPageCanvasProps {
  pdfBytes: Uint8Array;
  pageNumber: number;
  zoom?: number;
}

export function PdfPageCanvas({
  pdfBytes,
  pageNumber,
  zoom = 1,
}: PdfPageCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(380);

  // Measure available container width for crisp fit-to-width rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(240, el.clientWidth - 16);
      setContainerWidth(next);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document when bytes change
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    setIsLoading(true);
    setRenderError(null);

    const loadingTask = pdfjsLib.getDocument({
      data: pdfBytes.slice(),
      verbosity: 0,
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
      })
      .catch((err) => {
        if (cancelled) return;
        setRenderError(
          err instanceof Error
            ? err.message
            : 'No se pudo renderizar la vista previa del PDF.'
        );
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
      void loadingTask.destroy();
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
    };
  }, [pdfBytes]);

  // Render active page onto canvas
  useEffect(() => {
    if (!pdfDoc) return;

    let cancelled = false;
    let activeRenderTask: RenderTask | null = null;

    const renderPage = async () => {
      setIsLoading(true);
      setRenderError(null);

      try {
        const safePageNum = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
        const page = await pdfDoc.getPage(safePageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = containerWidth / baseViewport.width;
        const effectiveScale = fitScale * zoom;
        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);

        const viewport = page.getViewport({ scale: effectiveScale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const transform =
          outputScale !== 1
            ? [outputScale, 0, 0, outputScale, 0, 0]
            : undefined;

        activeRenderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
          transform,
        });

        await activeRenderTask.promise;
        if (!cancelled) {
          setIsLoading(false);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const name =
          err instanceof Error ? err.name : '';
        if (name === 'RenderingCancelledException') return;
        setRenderError('No se pudo dibujar esta página del PDF.');
        setIsLoading(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (activeRenderTask) {
        activeRenderTask.cancel();
      }
    };
  }, [pdfDoc, pageNumber, containerWidth, zoom]);

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-2 flex justify-center min-h-[260px]"
    >
      {renderError ? (
        <div className="flex items-center justify-center p-6 text-xs text-red-700 text-center">
          {renderError}
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className="block rounded-xs bg-white shadow-xs"
          />
          {isLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-100/75 text-xs text-slate-600">
              Renderizando página {pageNumber}...
            </div>
          )}
        </>
      )}
    </div>
  );
}
