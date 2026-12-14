import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Send,
  Trash2,
} from 'lucide-react';
import type { ChatMessage, ExtractedDocument } from '../types';
import {
  buildConversationExport,
  stripExtension,
  triggerFileDownload,
} from '../utils/download';

interface ChatWorkspaceProps {
  document: ExtractedDocument | null;
  messages: ChatMessage[];
  isSending: boolean;
  onSendQuestion: (question: string) => void;
  onClearChat: () => void;
  onLoadSample: (type: 'csv' | 'pdf') => void;
  composerRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function ChatWorkspace({
  document,
  messages,
  isSending,
  onSendQuestion,
  onClearChat,
  onLoadSample,
  composerRef,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = composerRef ?? internalTextareaRef;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !document || isSending) return;
    setInput('');
    onSendQuestion(trimmed);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadThread = (format: 'txt' | 'md') => {
    if (!document || messages.length === 0) return;
    const content = buildConversationExport(document, messages, format);
    const base = stripExtension(document.fileName);
    triggerFileDownload(
      content,
      `consulta_${base}.${format}`,
      format === 'md' ? 'text/markdown' : 'text/plain'
    );
  };

  const handleDownloadSingle = (
    content: string,
    index: number,
    format: 'txt' | 'md'
  ) => {
    if (!document) return;
    const base = stripExtension(document.fileName);
    triggerFileDownload(
      content,
      `respuesta_${index}_${base}.${format}`,
      format === 'md' ? 'text/markdown' : 'text/plain'
    );
  };

  const suggestedQuestions =
    document?.fileType === 'csv'
      ? [
          'Genera un resumen ejecutivo con las métricas clave del archivo.',
          '¿Cuáles son los totales y promedios por columna numérica?',
          '¿Qué registros o categorías destacan por mayor volumen o importe?',
        ]
      : [
          'Resume el documento citando la información de cada página.',
          '¿Cuáles son los precios, plazos o condiciones mencionados?',
          'Lista todos los servicios o conceptos principales encontrados.',
        ];

  const hasAssistantMessages = messages.some(
    (m) => m.role === 'assistant' && !m.isError
  );

  return (
    <section className="flex flex-col bg-slate-50 lg:h-[calc(100vh-3.5rem)] min-w-0">
      {/* Grounded Chat Toolbar */}
      <div className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {document
              ? `Chat estricto: ${document.fileName}`
              : 'Chat documental estricto'}
          </p>
          <p className="text-xs text-slate-500">
            Responde únicamente con base en el contenido del archivo cargado
          </p>
        </div>

        {document && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSending}
              onClick={() =>
                onSendQuestion(
                  document.fileType === 'csv'
                    ? 'Genera un resumen estadístico y de hallazgos completo basado únicamente en este CSV.'
                    : 'Genera un resumen estructurado completo de este PDF citando cada página.'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Resumir archivo
            </button>

            {hasAssistantMessages && (
              <>
                <button
                  type="button"
                  onClick={() => handleDownloadThread('txt')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar .txt</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadThread('md')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar .md</span>
                </button>
              </>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                title="Limpiar conversación"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chat Stream */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        {!document ? (
          <div className="max-w-xl mx-auto mt-8 bg-white border border-slate-200 rounded-xl p-8">
            <h1 className="text-xl font-bold text-slate-900">
              Consulta tus archivos CSV y PDF con precisión
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Sube un reporte de ventas en CSV o un catálogo y cotización en PDF
              en el panel izquierdo. El sistema extrae los datos completos y
              consulta a Gemini con instrucciones estrictas para responder solo
              con lo que está en tu archivo.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-100 text-xs">
              <div>
                <p className="font-semibold text-slate-900">01. Sube o arrastra</p>
                <p className="mt-1 text-slate-500 leading-relaxed">
                  Acepta archivos .csv y .pdf de hasta 20 MB.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">02. Inspecciona</p>
                <p className="mt-1 text-slate-500 leading-relaxed">
                  Revisa páginas extraídas o estadísticas tabulares.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">03. Consulta y exporta</p>
                <p className="mt-1 text-slate-500 leading-relaxed">
                  Descarga respuestas o resúmenes en .txt o .md.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onLoadSample('csv')}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Cargar ejemplo CSV
              </button>
              <button
                type="button"
                onClick={() => onLoadSample('pdf')}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Cargar ejemplo PDF
              </button>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="max-w-2xl mx-auto mt-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 text-slate-900">
                <FileText className="h-4 w-4 text-teal-700" />
                <h2 className="text-base font-semibold">
                  Archivo listo para consultar
                </h2>
              </div>
              <p className="mt-1.5 text-sm text-slate-600">
                Escribe cualquier pregunta abajo o elige una consulta sugerida
                para comenzar:
              </p>

              <div className="mt-4 flex flex-col gap-2">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => onSendQuestion(q)}
                    className="text-left px-4 py-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/40 transition-colors disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-5">
            {messages.map((msg, idx) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-xl rounded-xl bg-slate-900 px-4 py-3 text-sm text-white leading-relaxed">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex justify-start">
                  <div
                    className={`w-full max-w-3xl rounded-xl border px-5 py-4 ${
                      msg.isError
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    {msg.isError ? (
                      <div className="flex items-start gap-2.5 text-sm">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                        <span>{msg.content}</span>
                      </div>
                    ) : (
                      <>
                        <div className="markdown-body">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content}
                          </ReactMarkdown>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="tabular-nums">{msg.timestamp}</span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-teal-700" />
                                  <span className="text-teal-700">Copiado</span>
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
                              onClick={() =>
                                handleDownloadSingle(msg.content, idx + 1, 'txt')
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>.txt</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadSingle(msg.content, idx + 1, 'md')
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>.md</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )
            )}

            {isSending && (
              <div className="flex justify-start">
                <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600">
                  Analizando contenido del archivo con Gemini...
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Chat Composer */}
      <div className="bg-white border-t border-slate-200 px-6 py-4">
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl mx-auto flex items-end gap-3"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            disabled={!document || isSending}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              document
                ? `Pregunta algo sobre ${document.fileName}...`
                : 'Carga primero un archivo .csv o .pdf para consultar'
            }
            className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
          />
          <button
            type="submit"
            disabled={!document || isSending || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <span>Enviar</span>
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
