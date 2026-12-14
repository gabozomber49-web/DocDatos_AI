import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ExtractedDocument } from '../types';

interface DocumentChartProps {
  document: ExtractedDocument;
  selectedPdfPage?: number;
  onSelectPdfPage?: (pageNumber: number) => void;
}

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Number.isInteger(value)) return value.toLocaleString('es-ES');
  return value.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseLooseNumber(val: string | number | null | undefined): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return null;
  const cleaned = val
    .trim()
    .replace(/[$€£¥%]/g, '')
    .replace(/\s+/g, '')
    .replace(/,(?=\d{3}(?:\D|$))/g, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function DocumentChart({
  document,
  selectedPdfPage,
  onSelectPdfPage,
}: DocumentChartProps) {
  // PDF state
  const [pdfMetric, setPdfMetric] = useState<'wordCount' | 'charCount'>(
    'wordCount'
  );

  // CSV state
  const numericCols = useMemo(
    () => document.csv?.columns.filter((c) => c.type === 'numeric') ?? [],
    [document.csv]
  );
  const textCols = useMemo(
    () => document.csv?.columns.filter((c) => c.type === 'text') ?? [],
    [document.csv]
  );

  const [csvMode, setCsvMode] = useState<'stats' | 'categories' | 'series'>(
    'stats'
  );
  const [selectedNumCol, setSelectedNumCol] = useState<string>(
    numericCols[0]?.name ?? ''
  );
  const [selectedTextCol, setSelectedTextCol] = useState<string>(
    textCols[0]?.name ?? ''
  );

  useEffect(() => {
    setSelectedNumCol(numericCols[0]?.name ?? '');
    setSelectedTextCol(textCols[0]?.name ?? '');
    if (numericCols.length > 0) {
      setCsvMode('stats');
    } else if (textCols.length > 0) {
      setCsvMode('categories');
    }
  }, [document.id, numericCols, textCols]);

  // PDF chart rendering
  if (document.fileType === 'pdf' && document.pdf) {
    const pages = document.pdf.pages;
    const chartData = pages.map((p) => ({
      name: `Pág. ${p.pageNumber}`,
      pageNumber: p.pageNumber,
      wordCount: p.wordCount,
      charCount: p.charCount,
    }));

    const avgWords =
      pages.length > 0 ? document.pdf.totalWords / pages.length : 0;
    const densest = pages.reduce(
      (best, cur) => (cur.wordCount > best.wordCount ? cur : best),
      pages[0]
    );

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setPdfMetric('wordCount')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                pdfMetric === 'wordCount'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Palabras por página
            </button>
            <button
              type="button"
              onClick={() => setPdfMetric('charCount')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                pdfMetric === 'charCount'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Caracteres por página
            </button>
          </div>
        </div>

        {/* Clean unboxed summary metrics */}
        <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-3 text-xs tabular-nums">
          <div>
            <p className="text-slate-500">Total páginas</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
              {pages.length}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Prom. palabras</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
              {formatNum(avgWords)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Mayor densidad</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
              {densest ? `Pág. ${densest.pageNumber}` : '—'}
            </p>
          </div>
        </div>

        <div className="h-64 w-full rounded-lg border border-slate-200 bg-white p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value) => [
                  formatNum(Number(value ?? 0)),
                  pdfMetric === 'wordCount' ? 'Palabras' : 'Caracteres',
                ]}
              />
              <Bar
                dataKey={pdfMetric}
                radius={[4, 4, 0, 0]}
                className={onSelectPdfPage ? 'cursor-pointer' : undefined}
                onClick={(entry) => {
                  const p = (entry as { pageNumber?: number })?.pageNumber;
                  if (p && onSelectPdfPage) {
                    onSelectPdfPage(p);
                  }
                }}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.pageNumber}
                    fill={
                      selectedPdfPage === entry.pageNumber
                        ? '#0f766e'
                        : '#14b8a6'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <p className="text-xs text-slate-500">
          Haz clic en una barra para seleccionar esa página en el visor.
        </p>
      </div>
    );
  }

  // CSV chart rendering
  if (document.fileType === 'csv' && document.csv) {
    const activeNumCol =
      numericCols.find((c) => c.name === selectedNumCol) ?? numericCols[0];
    const activeTextCol =
      textCols.find((c) => c.name === selectedTextCol) ?? textCols[0];

    const statsBarData = activeNumCol
      ? [
          { metric: 'Mínimo', valor: activeNumCol.min ?? 0 },
          { metric: 'Mediana', valor: activeNumCol.median ?? 0 },
          { metric: 'Promedio', valor: activeNumCol.mean ?? 0 },
          { metric: 'Máximo', valor: activeNumCol.max ?? 0 },
        ]
      : [];

    const categoryBarData = (activeTextCol?.topValues ?? []).map((item) => ({
      name:
        item.value.length > 18 ? `${item.value.slice(0, 17)}…` : item.value,
      fullName: item.value,
      registros: item.count,
    }));

    const labelCol = textCols[0]?.name;
    const seriesData = activeNumCol
      ? document.csv.previewRows
          .map((row, idx) => {
            const val = parseLooseNumber(row[activeNumCol.name]);
            if (val === null) return null;
            const rawLabel = labelCol ? String(row[labelCol] ?? '') : `#${idx + 1}`;
            return {
              index: `#${idx + 1}`,
              label:
                rawLabel.length > 14 ? `${rawLabel.slice(0, 13)}…` : rawLabel,
              fullLabel: rawLabel,
              valor: val,
            };
          })
          .filter(
            (
              item
            ): item is {
              index: string;
              label: string;
              fullLabel: string;
              valor: number;
            } => item !== null
          )
      : [];

    return (
      <div className="space-y-4">
        {/* Mode Switch */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {numericCols.length > 0 && (
            <button
              type="button"
              onClick={() => setCsvMode('stats')}
              className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                csvMode === 'stats'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Estadísticas
            </button>
          )}
          {textCols.length > 0 && (
            <button
              type="button"
              onClick={() => setCsvMode('categories')}
              className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                csvMode === 'categories'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Frecuencias
            </button>
          )}
          {numericCols.length > 0 && (
            <button
              type="button"
              onClick={() => setCsvMode('series')}
              className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                csvMode === 'series'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tendencia
            </button>
          )}
        </div>

        {/* Column Selector */}
        {csvMode === 'categories' && textCols.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="chart-text-col"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Columna:
            </label>
            <select
              id="chart-text-col"
              value={activeTextCol?.name ?? ''}
              onChange={(e) => setSelectedTextCol(e.target.value)}
              className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {textCols.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name} ({col.uniqueCount} únicos)
                </option>
              ))}
            </select>
          </div>
        )}

        {csvMode !== 'categories' && numericCols.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="chart-num-col"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Métrica numérica:
            </label>
            <select
              id="chart-num-col"
              value={activeNumCol?.name ?? ''}
              onChange={(e) => setSelectedNumCol(e.target.value)}
              className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
            >
              {numericCols.map((col) => (
                <option key={col.name} value={col.name}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Stats KPI strip */}
        {csvMode !== 'categories' && activeNumCol && (
          <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-3 text-xs tabular-nums">
            <div>
              <p className="text-slate-500">Suma total</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                {formatNum(activeNumCol.sum ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Promedio</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                {formatNum(activeNumCol.mean ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Máximo</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                {formatNum(activeNumCol.max ?? 0)}
              </p>
            </div>
          </div>
        )}

        {/* Recharts Canvas */}
        <div className="h-64 w-full rounded-lg border border-slate-200 bg-white p-3">
          {csvMode === 'stats' && statsBarData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={statsBarData}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="metric"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [
                    formatNum(Number(value ?? 0)),
                    activeNumCol?.name ?? 'Valor',
                  ]}
                />
                <Bar dataKey="valor" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : csvMode === 'categories' && categoryBarData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryBarData}
                layout="vertical"
                margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                  allowDecimals={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                  width={105}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  labelFormatter={(_, payload) =>
                    String(
                      (payload?.[0]?.payload as { fullName?: string })?.fullName ??
                        ''
                    )
                  }
                  formatter={(value) => [
                    formatNum(Number(value ?? 0)),
                    'Registros',
                  ]}
                />
                <Bar dataKey="registros" fill="#0d9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : csvMode === 'series' && seriesData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={seriesData}
                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="tealAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f766e" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#0f766e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="index"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as
                      | { index?: string; fullLabel?: string }
                      | undefined;
                    return row
                      ? `${row.index} · ${row.fullLabel}`
                      : '';
                  }}
                  formatter={(value) => [
                    formatNum(Number(value ?? 0)),
                    activeNumCol?.name ?? 'Valor',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="valor"
                  stroke="#0f766e"
                  strokeWidth={2}
                  fill="url(#tealAreaGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No hay suficientes valores graficables en esta columna.
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
