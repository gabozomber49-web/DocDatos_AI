import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createSampleCsvBuffer,
  createSamplePdfBuffer,
  extractCsvSummary,
  extractPdfByPage,
} from './server/extractors.ts';
import { askGroundedQuestion, type ConversationTurn } from './server/gemini.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB
  },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/extract', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No se recibió ningún archivo.' });
      return;
    }

    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(originalName).toLowerCase();

    if (ext === '.pdf' || file.mimetype === 'application/pdf') {
      const extracted = await extractPdfByPage(file.buffer, originalName);
      res.json(extracted);
      return;
    }

    if (
      ext === '.csv' ||
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.ms-excel'
    ) {
      const extracted = extractCsvSummary(file.buffer, originalName);
      res.json(extracted);
      return;
    }

    res.status(400).json({
      error: 'Formato no compatible. Sube únicamente archivos .csv o .pdf.',
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Error al procesar el archivo.';
    res.status(400).json({ error: message });
  }
});

app.get('/api/sample/pdf/file', (_req, res) => {
  try {
    const { fileName, buffer } = createSamplePdfBuffer();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.send(buffer);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Error al generar el PDF de ejemplo.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/sample/:type', async (req, res) => {
  try {
    const type = req.params.type;
    if (type === 'csv') {
      const { fileName, buffer } = createSampleCsvBuffer();
      const extracted = extractCsvSummary(buffer, fileName);
      res.json(extracted);
      return;
    }
    if (type === 'pdf') {
      const { fileName, buffer } = createSamplePdfBuffer();
      const extracted = await extractPdfByPage(buffer, fileName);
      res.json(extracted);
      return;
    }
    res.status(404).json({ error: 'Archivo de ejemplo no encontrado.' });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Error al generar el archivo de ejemplo.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const body = req.body as {
      fileName?: string;
      fileType?: 'pdf' | 'csv';
      contextText?: string;
      history?: ConversationTurn[];
      question?: string;
    };

    if (!body.contextText || !body.fileName || !body.fileType) {
      res.status(400).json({
        error: 'Debes cargar un archivo .csv o .pdf antes de hacer preguntas.',
      });
      return;
    }

    const question = (body.question ?? '').trim();
    if (!question) {
      res.status(400).json({ error: 'La pregunta no puede estar vacía.' });
      return;
    }

    const answer = await askGroundedQuestion({
      fileName: body.fileName,
      fileType: body.fileType,
      contextText: body.contextText,
      history: Array.isArray(body.history) ? body.history : [],
      question,
    });

    res.json({ answer });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'statusCode' in err &&
      typeof (err as { statusCode?: number }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message =
      err instanceof Error ? err.message : 'Error interno al consultar Gemini.';
    res.status(status).json({ error: message });
  }
});

app.get('/api/streamlit-bundle', (_req, res) => {
  try {
    const baseDir = path.join(__dirname, 'streamlit');
    const appPy = fs.readFileSync(path.join(baseDir, 'app.py'), 'utf8');
    const requirementsTxt = fs.readFileSync(
      path.join(baseDir, 'requirements.txt'),
      'utf8'
    );
    const envExample = fs.readFileSync(
      path.join(baseDir, '.env.example'),
      'utf8'
    );
    res.json({ appPy, requirementsTxt, envExample });
  } catch {
    res.status(500).json({
      error: 'No se pudieron leer los archivos fuente de Streamlit.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor activo en http://localhost:${PORT}`);
  });
}

startServer();
