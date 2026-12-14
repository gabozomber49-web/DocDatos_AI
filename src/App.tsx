import { useRef, useState } from 'react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DocumentInspector } from './components/DocumentInspector';
import { StreamlitModal } from './components/StreamlitModal';
import type { ChatMessage, ExtractedDocument } from './types';
import {
  buildConversationExport,
  stripExtension,
  triggerFileDownload,
} from './utils/download';

export default function App() {
  const [document, setDocument] = useState<ExtractedDocument | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [isExpandedPdf, setIsExpandedPdf] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<
    'summary' | 'table' | 'chart' | 'raw'
  >('summary');
  const [isStreamlitOpen, setIsStreamlitOpen] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const handleUploadFile = async (file: File) => {
    setExtractError(null);
    setIsExtracting(true);
    try {
      const isPdf =
        file.name.toLowerCase().endsWith('.pdf') ||
        file.type === 'application/pdf';

      const formData = new FormData();
      formData.append('file', file);

      const [response, buffer] = await Promise.all([
        fetch('/api/extract', {
          method: 'POST',
          body: formData,
        }),
        isPdf ? file.arrayBuffer() : Promise.resolve(null),
      ]);

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo procesar el archivo.');
      }

      setDocument(data as ExtractedDocument);
      setPdfBytes(buffer ? new Uint8Array(buffer) : null);
      if (!isPdf) {
        setIsExpandedPdf(false);
      }
      setMessages([]);
      setInspectorTab('summary');
    } catch (err: unknown) {
      setExtractError(
        err instanceof Error ? err.message : 'Error al subir el archivo.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleLoadSample = async (type: 'csv' | 'pdf') => {
    setExtractError(null);
    setIsExtracting(true);
    try {
      const [response, pdfFileResponse] = await Promise.all([
        fetch(`/api/sample/${type}`),
        type === 'pdf' ? fetch('/api/sample/pdf/file') : Promise.resolve(null),
      ]);

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo cargar el archivo de ejemplo.');
      }

      let bytes: Uint8Array | null = null;
      if (pdfFileResponse && pdfFileResponse.ok) {
        bytes = new Uint8Array(await pdfFileResponse.arrayBuffer());
      }

      setDocument(data as ExtractedDocument);
      setPdfBytes(bytes);
      if (type !== 'pdf') {
        setIsExpandedPdf(false);
      }
      setMessages([]);
      setInspectorTab('summary');
    } catch (err: unknown) {
      setExtractError(
        err instanceof Error ? err.message : 'Error al cargar el ejemplo.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSendQuestion = async (question: string) => {
    if (!document) return;

    const nowLabel = new Date().toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
      timestamp: nowLabel,
    };

    const historyForRequest = messages
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: document.fileName,
          fileType: document.fileType,
          contextText: document.contextText,
          history: historyForRequest,
          question,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error al consultar la API de Gemini.');
      }

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.answer,
        timestamp: new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      const errorMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content:
          err instanceof Error
            ? err.message
            : 'No se pudo obtener respuesta de Gemini.',
        timestamp: new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        isError: true,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const hasExportableChat =
    document !== null && messages.some((m) => m.role === 'assistant' && !m.isError);

  const handlePrimaryHeaderAction = () => {
    if (hasExportableChat && document) {
      const md = buildConversationExport(document, messages, 'md');
      triggerFileDownload(
        md,
        `consulta_${stripExtension(document.fileName)}.md`,
        'text/markdown'
      );
      return;
    }
    uploadInputRef.current?.click();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="/"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          DocuDatos
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Subir archivo
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('summary')}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Resumen
          </button>
          <button
            type="button"
            onClick={() => composerRef.current?.focus()}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Chat
          </button>
          <button
            type="button"
            onClick={() => setIsStreamlitOpen(true)}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Python / Streamlit
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handlePrimaryHeaderAction}
            className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            {hasExportableChat ? 'Exportar .md' : 'Seleccionar archivo'}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main
        className={`flex-1 grid grid-cols-1 min-h-0 ${
          isExpandedPdf &&
          document?.fileType === 'pdf' &&
          inspectorTab === 'summary'
            ? 'lg:grid-cols-[740px_1fr]'
            : 'lg:grid-cols-[440px_1fr]'
        }`}
      >
        <DocumentInspector
          document={document}
          pdfBytes={pdfBytes}
          isExpandedPdf={isExpandedPdf}
          onToggleExpandedPdf={() => setIsExpandedPdf((prev) => !prev)}
          isExtracting={isExtracting}
          extractError={extractError}
          onUploadFile={handleUploadFile}
          onLoadSample={handleLoadSample}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          uploadInputRef={uploadInputRef}
        />

        <ChatWorkspace
          document={document}
          messages={messages}
          isSending={isSending}
          onSendQuestion={handleSendQuestion}
          onClearChat={() => setMessages([])}
          onLoadSample={handleLoadSample}
          composerRef={composerRef}
        />
      </main>

      <StreamlitModal
        isOpen={isStreamlitOpen}
        onClose={() => setIsStreamlitOpen(false)}
      />
    </div>
  );
}
