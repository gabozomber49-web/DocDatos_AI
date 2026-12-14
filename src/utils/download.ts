import type { ChatMessage, ExtractedDocument } from '../types';

export function triggerFileDownload(
  content: string,
  fileName: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '');
}

export function buildConversationExport(
  doc: ExtractedDocument,
  messages: ChatMessage[],
  format: 'txt' | 'md'
): string {
  const baseHeader =
    doc.fileType === 'csv' && doc.csv
      ? `${doc.csv.rowCount} filas · ${doc.csv.columnCount} columnas`
      : doc.pdf
      ? `${doc.pdf.totalPages} páginas · ${doc.pdf.totalWords} palabras`
      : '';

  if (format === 'md') {
    const lines: string[] = [
      `# Consulta documental: ${doc.fileName}`,
      '',
      `- **Tipo:** ${doc.fileType.toUpperCase()}`,
      `- **Detalle:** ${baseHeader}`,
      `- **Exportado:** ${new Date().toLocaleString('es-ES')}`,
      '',
    ];

    if (doc.fileType === 'csv' && doc.csv) {
      lines.push(doc.csv.statisticalMarkdown, '');
    }

    lines.push('---', '', '## Conversación', '');
    for (const msg of messages) {
      const label = msg.role === 'user' ? 'Pregunta' : 'Respuesta';
      lines.push(`### ${label}`, '', msg.content, '');
    }
    return lines.join('\n');
  }

  const lines: string[] = [
    `CONSULTA DOCUMENTAL: ${doc.fileName}`,
    `Tipo: ${doc.fileType.toUpperCase()} | ${baseHeader}`,
    `Exportado: ${new Date().toLocaleString('es-ES')}`,
    '============================================================',
    '',
  ];

  for (const msg of messages) {
    const label = msg.role === 'user' ? '[PREGUNTA]' : '[RESPUESTA]';
    lines.push(label, msg.content, '', '------------------------------------------------------------', '');
  }

  return lines.join('\n');
}

export function buildTranscriptExport(
  doc: ExtractedDocument,
  format: 'txt' | 'md'
): string {
  const exportedAt = new Date().toLocaleString('es-ES');

  if (doc.fileType === 'pdf' && doc.pdf) {
    if (format === 'md') {
      const lines: string[] = [
        `# Transcripción completa: ${doc.fileName}`,
        '',
        `- **Tipo:** PDF`,
        `- **Páginas:** ${doc.pdf.totalPages}`,
        `- **Palabras:** ${doc.pdf.totalWords.toLocaleString('es-ES')}`,
        `- **Exportado:** ${exportedAt}`,
        '',
        '---',
        '',
      ];
      for (const page of doc.pdf.pages) {
        lines.push(
          `## Página ${page.pageNumber} de ${doc.pdf.totalPages}`,
          '',
          page.text,
          ''
        );
      }
      return lines.join('\n');
    }

    const lines: string[] = [
      `TRANSCRIPCIÓN COMPLETA: ${doc.fileName}`,
      `Tipo: PDF | Páginas: ${doc.pdf.totalPages} | Palabras: ${doc.pdf.totalWords.toLocaleString('es-ES')}`,
      `Exportado: ${exportedAt}`,
      '============================================================',
      '',
    ];
    for (const page of doc.pdf.pages) {
      lines.push(
        `[Página ${page.pageNumber} de ${doc.pdf.totalPages}]`,
        page.text,
        '',
        '------------------------------------------------------------',
        ''
      );
    }
    return lines.join('\n');
  }

  if (format === 'md') {
    const lines: string[] = [
      `# Transcripción y resumen: ${doc.fileName}`,
      '',
      `- **Tipo:** CSV`,
      ...(doc.csv
        ? [
            `- **Filas:** ${doc.csv.rowCount.toLocaleString('es-ES')}`,
            `- **Columnas:** ${doc.csv.columnCount}`,
          ]
        : []),
      `- **Exportado:** ${exportedAt}`,
      '',
      '---',
      '',
      doc.contextText,
      '',
    ];
    return lines.join('\n');
  }

  return [
    `TRANSCRIPCIÓN COMPLETA: ${doc.fileName}`,
    `Tipo: CSV${doc.csv ? ` | Filas: ${doc.csv.rowCount.toLocaleString('es-ES')} | Columnas: ${doc.csv.columnCount}` : ''}`,
    `Exportado: ${exportedAt}`,
    '============================================================',
    '',
    doc.contextText,
    '',
  ].join('\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
