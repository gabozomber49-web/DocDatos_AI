import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { StreamlitBundle } from '../types';
import { triggerFileDownload } from '../utils/download';

interface StreamlitModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function StreamlitModal({ isOpen, onClose }: StreamlitModalProps) {
  const [bundle, setBundle] = useState<StreamlitBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<'app' | 'req' | 'env'>('app');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen || bundle) return;
    fetch('/api/streamlit-bundle')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando código');
        setBundle(data as StreamlitBundle);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Error inesperado');
      });
  }, [isOpen, bundle]);

  if (!isOpen) return null;

  const currentCode =
    activeFile === 'app'
      ? bundle?.appPy ?? ''
      : activeFile === 'req'
      ? bundle?.requirementsTxt ?? ''
      : bundle?.envExample ?? '';

  const currentFileName =
    activeFile === 'app'
      ? 'app.py'
      : activeFile === 'req'
      ? 'requirements.txt'
      : '.env.example';

  const handleCopy = async () => {
    if (!currentCode) return;
    await navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="streamlit-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[88vh] bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="streamlit-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Implementación 100% Python + Streamlit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Python 3.10+ · google-genai · pandas · pypdf · streamlit ·
              python-dotenv
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Cerrar ventana"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveFile('app')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeFile === 'app'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              app.py
            </button>
            <button
              type="button"
              onClick={() => setActiveFile('req')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeFile === 'req'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              requirements.txt
            </button>
            <button
              type="button"
              onClick={() => setActiveFile('env')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeFile === 'env'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              .env.example
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!currentCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-700" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!currentCode}
              onClick={() =>
                triggerFileDownload(currentCode, currentFileName, 'text/plain')
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Descargar {currentFileName}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-950 text-slate-100">
          {error ? (
            <p className="text-sm text-red-400">{error}</p>
          ) : !bundle ? (
            <p className="text-sm text-slate-400">Cargando archivos...</p>
          ) : (
            <pre className="text-xs font-mono leading-relaxed whitespace-pre overflow-x-auto">
              {currentCode}
            </pre>
          )}
        </div>

        <div className="px-6 py-3 bg-white border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>
            Ejecución local:{' '}
            <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
              pip install -r requirements.txt && streamlit run app.py
            </code>
          </span>
        </div>
      </div>
    </div>
  );
}
