import crypto from 'crypto';
import Papa from 'papaparse';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  CsvColumnSummary,
  ExtractedDocument,
  PdfPageContent,
} from '../src/types.ts';

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Number.isInteger(n)) return n.toLocaleString('es-ES');
  return n.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseNumericCandidate(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Strip currency symbols, spaces, and thousands separators carefully
  const normalized = trimmed
    .replace(/[$€£¥%]/g, '')
    .replace(/\s+/g, '')
    .replace(/,(?=\d{3}(?:\D|$))/g, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function extractPdfByPage(
  buffer: Buffer,
  fileName: string
): Promise<ExtractedDocument> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;
  const pages: PdfPageContent[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
      const y = textItem.transform ? Math.round(textItem.transform[5]) : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = textItem.str;
      } else {
        if (
          currentLine.length > 0 &&
          !currentLine.endsWith(' ') &&
          !textItem.str.startsWith(' ')
        ) {
          currentLine += ' ';
        }
        currentLine += textItem.str;
      }

      if (textItem.hasEOL) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = '';
        lastY = null;
      } else {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const pageText = lines.join('\n').trim();
    pages.push({
      pageNumber: pageNum,
      text: pageText || '(Página sin texto extraíble)',
      charCount: pageText.length,
      wordCount: countWords(pageText),
    });
  }

  const totalWords = pages.reduce((acc, p) => acc + p.wordCount, 0);
  const fullText = pages
    .map((p) => `--- [Página ${p.pageNumber} de ${totalPages}] ---\n${p.text}`)
    .join('\n\n');

  const maxChars = 140_000;
  const truncated = fullText.length > maxChars;
  const contextText = truncated
    ? `${fullText.slice(0, maxChars)}\n\n[Nota: El documento excede el límite de contexto y fue truncado.]`
    : fullText;

  return {
    id: crypto.randomUUID(),
    fileName,
    fileType: 'pdf',
    fileSizeBytes: buffer.length,
    extractedAt: new Date().toISOString(),
    contextText,
    truncated,
    pdf: {
      totalPages,
      totalWords,
      pages,
    },
  };
}

export function extractCsvSummary(
  buffer: Buffer,
  fileName: string
): ExtractedDocument {
  let rawText = buffer.toString('utf8');
  if (rawText.includes('\uFFFD')) {
    rawText = buffer.toString('latin1');
  }
  // Strip UTF-8 BOM if present
  rawText = rawText.replace(/^\uFEFF/, '');

  const parsed = Papa.parse<Record<string, string>>(rawText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  const rows = parsed.data ?? [];

  if (headers.length === 0) {
    throw new Error(
      'El archivo CSV no contiene encabezados de columna válidos.'
    );
  }

  const columns: CsvColumnSummary[] = headers.map((header) => {
    const rawValues = rows.map((r) => (r[header] ?? '').trim());
    const nonNullValues = rawValues.filter((v) => v !== '');
    const nullCount = rawValues.length - nonNullValues.length;
    const uniqueValues = new Set(nonNullValues);

    const numericCandidates = nonNullValues
      .map(parseNumericCandidate)
      .filter((v): v is number => v !== null);

    const isNumeric =
      nonNullValues.length > 0 &&
      numericCandidates.length >= nonNullValues.length * 0.85;

    if (isNumeric && numericCandidates.length > 0) {
      const sorted = [...numericCandidates].sort((a, b) => a - b);
      const sum = numericCandidates.reduce((acc, v) => acc + v, 0);
      const mean = sum / numericCandidates.length;
      return {
        name: header,
        type: 'numeric',
        nonNullCount: nonNullValues.length,
        nullCount,
        uniqueCount: uniqueValues.size,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean,
        median: medianOf(sorted),
        sum,
      };
    }

    const freq = new Map<string, number>();
    for (const val of nonNullValues) {
      freq.set(val, (freq.get(val) ?? 0) + 1);
    }
    const topValues = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));

    return {
      name: header,
      type: 'text',
      nonNullCount: nonNullValues.length,
      nullCount,
      uniqueCount: uniqueValues.size,
      topValues,
    };
  });

  // Build statistical Markdown table
  const numericCols = columns.filter((c) => c.type === 'numeric');
  const textCols = columns.filter((c) => c.type === 'text');

  const mdLines: string[] = [];
  mdLines.push(`### Resumen general del archivo CSV: ${fileName}`);
  mdLines.push(`- **Filas totales:** ${rows.length}`);
  mdLines.push(`- **Columnas totales:** ${headers.length}`);
  mdLines.push(`- **Columnas:** ${headers.join(', ')}`);
  mdLines.push('');

  if (numericCols.length > 0) {
    mdLines.push('### Estadísticas de columnas numéricas');
    mdLines.push(
      '| Columna | Válidos | Nulos | Suma | Promedio | Mediana | Mínimo | Máximo |'
    );
    mdLines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const col of numericCols) {
      mdLines.push(
        `| ${col.name} | ${col.nonNullCount} | ${col.nullCount} | ${formatNumber(col.sum ?? 0)} | ${formatNumber(col.mean ?? 0)} | ${formatNumber(col.median ?? 0)} | ${formatNumber(col.min ?? 0)} | ${formatNumber(col.max ?? 0)} |`
      );
    }
    mdLines.push('');
  }

  if (textCols.length > 0) {
    mdLines.push('### Resumen de columnas categóricas / texto');
    mdLines.push('| Columna | Válidos | Nulos | Únicos | Valores más frecuentes |');
    mdLines.push('| --- | ---: | ---: | ---: | --- |');
    for (const col of textCols) {
      const tops = (col.topValues ?? [])
        .map((t) => `${t.value} (${t.count})`)
        .join(', ');
      mdLines.push(
        `| ${col.name} | ${col.nonNullCount} | ${col.nullCount} | ${col.uniqueCount} | ${tops || '—'} |`
      );
    }
    mdLines.push('');
  }

  const statisticalMarkdown = mdLines.join('\n');

  // Build tabular representation of rows for Gemini (up to 400 rows / 110k chars)
  const maxRowsForContext = Math.min(rows.length, 400);
  const tableHeader = `| # | ${headers.join(' | ')} |`;
  const tableSep = `| ---: | ${headers.map(() => '---').join(' | ')} |`;
  const tableRows: string[] = [];

  for (let i = 0; i < maxRowsForContext; i++) {
    const row = rows[i];
    const cells = headers.map((h) =>
      String(row[h] ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
    );
    tableRows.push(`| ${i + 1} | ${cells.join(' | ')} |`);
  }

  const rowsNote =
    rows.length > maxRowsForContext
      ? `\n_(Mostrando las primeras ${maxRowsForContext} de ${rows.length} filas en la tabla; el resumen estadístico superior cubre las ${rows.length} filas completas.)_`
      : '';

  const fullContext = `${statisticalMarkdown}\n### Tabla de registros${rowsNote}\n${tableHeader}\n${tableSep}\n${tableRows.join('\n')}`;
  const maxChars = 140_000;
  const truncated = fullContext.length > maxChars;
  const contextText = truncated
    ? `${fullContext.slice(0, maxChars)}\n\n[Nota: Tabla truncada por longitud de contexto; las estadísticas generales cubren todas las filas.]`
    : fullContext;

  const previewRows = rows.slice(0, 50).map((row) => {
    const cleanRow: Record<string, string | number | null> = {};
    for (const h of headers) {
      const val = row[h];
      cleanRow[h] = val === undefined || val === '' ? null : val;
    }
    return cleanRow;
  });

  return {
    id: crypto.randomUUID(),
    fileName,
    fileType: 'csv',
    fileSizeBytes: buffer.length,
    extractedAt: new Date().toISOString(),
    contextText,
    truncated,
    csv: {
      rowCount: rows.length,
      columnCount: headers.length,
      headers,
      columns,
      previewRows,
      statisticalMarkdown,
    },
  };
}

export function createSampleCsvBuffer(): { fileName: string; buffer: Buffer } {
  const csvContent = [
    'Fecha,Sucursal,Vendedor,Categoria,Producto,Unidades,Precio_Unitario,Total_Venta,Metodo_Pago',
    '2026-01-05,Madrid Centro,Lucia Fernandez,Software,Licencia Suite Anual,4,480.00,1920.00,Transferencia',
    '2026-01-08,Barcelona Norte,Carlos Mendoza,Hardware,Terminal TPV Pro,2,650.00,1300.00,Tarjeta',
    '2026-01-12,Valencia Sur,Sofia Ruiz,Servicios,Implementacion CRM,1,1450.00,1450.00,Transferencia',
    '2026-01-15,Madrid Centro,Lucia Fernandez,Servicios,Soporte Trimestral,3,320.00,960.00,Transferencia',
    '2026-01-19,Sevilla Oeste,Diego Navarro,Software,Modulo Facturacion,6,210.00,1260.00,Tarjeta',
    '2026-01-24,Barcelona Norte,Carlos Mendoza,Software,Licencia Suite Anual,5,480.00,2400.00,Transferencia',
    '2026-01-29,Bilbao,Elena Torres,Hardware,Lector Codigo Barras,8,115.00,920.00,Tarjeta',
    '2026-02-03,Madrid Centro,Mateo Silva,Software,Licencia Suite Anual,3,480.00,1440.00,Transferencia',
    '2026-02-07,Valencia Sur,Sofia Ruiz,Hardware,Terminal TPV Pro,3,650.00,1950.00,Transferencia',
    '2026-02-11,Barcelona Norte,Carlos Mendoza,Servicios,Capacitacion Equipo,2,540.00,1080.00,Tarjeta',
    '2026-02-16,Sevilla Oeste,Diego Navarro,Servicios,Implementacion CRM,2,1450.00,2900.00,Transferencia',
    '2026-02-20,Bilbao,Elena Torres,Software,Modulo Facturacion,5,210.00,1050.00,Tarjeta',
    '2026-02-25,Madrid Centro,Lucia Fernandez,Hardware,Impresora Termica,4,290.00,1160.00,Tarjeta',
    '2026-03-02,Valencia Sur,Sofia Ruiz,Software,Licencia Suite Anual,7,480.00,3360.00,Transferencia',
    '2026-03-06,Barcelona Norte,Carlos Mendoza,Hardware,Terminal TPV Pro,4,650.00,2600.00,Transferencia',
    '2026-03-10,Madrid Centro,Mateo Silva,Servicios,Soporte Trimestral,4,320.00,1280.00,Tarjeta',
    '2026-03-14,Sevilla Oeste,Diego Navarro,Hardware,Impresora Termica,3,290.00,870.00,Tarjeta',
    '2026-03-19,Bilbao,Elena Torres,Servicios,Implementacion CRM,1,1450.00,1450.00,Transferencia',
    '2026-03-23,Madrid Centro,Lucia Fernandez,Software,Modulo Facturacion,9,210.00,1890.00,Transferencia',
    '2026-03-28,Barcelona Norte,Carlos Mendoza,Servicios,Auditoria de Datos,2,890.00,1780.00,Transferencia',
  ].join('\n');

  return {
    fileName: 'reporte_ventas_q1_2026.csv',
    buffer: Buffer.from(csvContent, 'utf8'),
  };
}

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPageStream(lines: { text: string; size: number; bold?: boolean }[]): string {
  const ops: string[] = ['BT'];
  let y = 760;
  for (const line of lines) {
    const fontKey = line.bold ? '/F2' : '/F1';
    ops.push(`${fontKey} ${line.size} Tf`);
    ops.push(`1 0 0 1 54 ${y} Tm`);
    ops.push(`(${escapePdfText(line.text)}) Tj`);
    y -= line.size + 8;
  }
  ops.push('ET');
  return ops.join('\n');
}

export function createSamplePdfBuffer(): { fileName: string; buffer: Buffer } {
  const pageContents = [
    buildPageStream([
      { text: 'ESTUDIO ANDINO - CATALOGO DE SERVICIOS Y TARIFAS 2026', size: 14, bold: true },
      { text: 'Cotizacion Referencial y Condiciones Comerciales', size: 11 },
      { text: ' ', size: 10 },
      { text: '1. SERVICIOS DE ANALITICA Y DATOS', size: 12, bold: true },
      { text: '- Diagnostico de Calidad de Datos: USD 1,200 (Entrega: 5 dias habiles)', size: 10 },
      { text: '  Incluye auditoria de tablas CSV/SQL, deteccion de nulos y duplicados.', size: 10 },
      { text: '- Tablero Ejecutivo de Ventas (BI): USD 2,850 (Entrega: 15 dias habiles)', size: 10 },
      { text: '  Incluye KPIs mensuales, margen por sucursal y capacitacion de 4 horas.', size: 10 },
      { text: '- Automatizacion de Reportes Mensuales: USD 1,600 (Entrega: 10 dias habiles)', size: 10 },
      { text: '  Generacion automatica en PDF y CSV enviada cada primer dia habil.', size: 10 },
    ]),
    buildPageStream([
      { text: '2. DESARROLLO WEB Y CONSULTORIA TECNICA', size: 12, bold: true },
      { text: '- Aplicacion Web Ligera a Medida: USD 3,400 (Entrega: 20 dias habiles)', size: 10 },
      { text: '  Backend API REST, autenticacion basica y exportacion de reportes.', size: 10 },
      { text: '- Integracion con APIs de Terceros: USD 1,450 (Entrega: 8 dias habiles)', size: 10 },
      { text: '  Conector seguro con ERP, CRM o pasarela de pagos.', size: 10 },
      { text: '- Bolsa de Horas de Soporte Mensual (20 horas): USD 980 / mes', size: 10 },
      { text: '  Tiempo de respuesta garantizado menor a 4 horas habiles.', size: 10 },
      { text: ' ', size: 10 },
      { text: 'Nota: Todos los precios estan expresados en dolares estadounidenses (USD)', size: 10 },
      { text: 'y no incluyen impuestos locales (IVA 21%).', size: 10 },
    ]),
    buildPageStream([
      { text: '3. CONDICIONES DE PAGO, GARANTIA Y VIGENCIA', size: 12, bold: true },
      { text: '- Forma de pago: 50% al aprobar la cotizacion y 50% contra entrega final.', size: 10 },
      { text: '- Validez de la propuesta: 30 dias calendario desde la fecha de emision.', size: 10 },
      { text: '- Garantia tecnica: 90 dias por defectos de funcionamiento sin costo.', size: 10 },
      { text: '- Descuento por contratacion anual de soporte: 15% sobre tarifa mensual.', size: 10 },
      { text: ' ', size: 10 },
      { text: 'Contacto comercial: ventas@estudioandino.ejemplo | Tel: +34 910 000 123', size: 10 },
    ]),
  ];

  // Construct valid PDF 1.4 objects
  const objects: string[] = [];
  // 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  // 2: Pages
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>\nendobj\n');
  // 3,4,5: Page objects (contents at 6,7,8; fonts at 9,10)
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 7 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>\nendobj\n'
  );
  objects.push(
    '5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 8 0 R /Resources << /Font << /F1 9 0 R /F2 10 0 R >> >> >>\nendobj\n'
  );
  // 6,7,8: Streams
  pageContents.forEach((stream, idx) => {
    const objNum = 6 + idx;
    objects.push(
      `${objNum} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });
  // 9,10: Fonts
  objects.push(
    '9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    '10 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return {
    fileName: 'catalogo_servicios_2026.pdf',
    buffer: Buffer.from(pdf, 'latin1'),
  };
}
