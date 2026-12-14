import { GoogleGenAI } from '@google/genai';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error(
        'No se encontró una clave válida de GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets.'
      ),
      { statusCode: 500 }
    );
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export async function askGroundedQuestion(params: {
  fileName: string;
  fileType: 'pdf' | 'csv';
  contextText: string;
  history: ConversationTurn[];
  question: string;
}): Promise<string> {
  const { fileName, fileType, contextText, history, question } = params;
  const ai = getGeminiClient();

  const fileLabel = fileType === 'pdf' ? 'documento PDF' : 'tabla y estadísticas CSV';

  const systemInstruction = `Eres un asistente analítico estricto de documentos y datos.
Tu ÚNICA fuente de verdad autorizada es el contenido del ${fileLabel} llamado "${fileName}" que se incluye al final de estas instrucciones.

REGLAS ESTRICTAS DE RESPUESTA:
1. Responde ÚNICAMENTE con base en la información, cifras, textos y tablas presentes de forma explícita en el archivo proporcionado.
2. Prohibido usar conocimiento externo, suposiciones, datos de memoria o completar información faltante.
3. Si la pregunta solicita un dato que NO está en el archivo cargado, responde claramente: "Esta información no se encuentra en el archivo cargado." y, si es útil, menciona brevemente qué secciones o columnas sí contiene el archivo.
4. Si el archivo es PDF, cita siempre el número de página exacto (por ejemplo: [Página 1], [Página 3]) donde aparece cada afirmación o cifra.
5. Si el archivo es CSV, cita los nombres exactos de las columnas y los valores reales del resumen estadístico o de las filas tabulares. Si realizas conteos, filtros o sumas sobre las filas visibles, muestra el detalle brevemente.
6. Redacta siempre en español claro y profesional, utilizando formato Markdown (listas o tablas cuando faciliten la lectura).
7. Si el usuario pide un resumen general, entrega una síntesis fiel, estructurada y verificable del archivo completo.

=== CONTENIDO EXTRAÍDO DEL ARCHIVO (${fileName}) ===
${contextText}
=== FIN DEL ARCHIVO ===`;

  const recentHistory = history.slice(-10).map((turn) => ({
    role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
    parts: [{ text: turn.content }],
  }));

  const contents = [
    ...recentHistory,
    {
      role: 'user' as const,
      parts: [{ text: question }],
    },
  ];

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
      },
    });

    const answer = response.text?.trim();
    if (!answer) {
      throw new Error('El modelo devolvió una respuesta vacía.');
    }
    return answer;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      throw Object.assign(
        new Error(
          'La clave de API de Gemini fue rechazada o es inválida. Verifica la configuración en Settings > Secrets.'
        ),
        { statusCode: 403 }
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw Object.assign(
        new Error(
          'Se alcanzó el límite de cuota de la API de Gemini. Intenta nuevamente en unos segundos o revisa tu plan en Settings > Secrets.'
        ),
        { statusCode: 429 }
      );
    }
    if (message.includes('NOT_FOUND') || message.includes('404')) {
      throw Object.assign(
        new Error('El modelo de Gemini configurado no está disponible en este momento.'),
        { statusCode: 404 }
      );
    }
    throw Object.assign(
      new Error(`Error al consultar la API de Gemini: ${message}`),
      { statusCode: 500 }
    );
  }
}
