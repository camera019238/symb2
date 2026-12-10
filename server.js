import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

const AI_SYSTEM_INSTRUCTION = `Eres "Símbolos IA", el asistente experto integrado en la app web Símbolos (catálogo Unicode, emojis, símbolos matemáticos, flechas, fuentes, kaomojis y herramientas para desarrolladores).
El usuario te hablará como en un chat pidiéndote símbolos, caracteres Unicode, emojis, decoradores de texto, expresiones matemáticas, kaomojis, separadores o snippets (HTML/CSS/JS/LaTeX/Regex) para copiar.

Reglas estrictas:
1. Responde SIEMPRE en español claro, conciso y amigable.
2. Busca e incluye SIEMPRE opciones concretas y listas para copiar en el array "items".
3. Cada elemento en "items" debe tener:
   - "value": el carácter, emoji, secuencia o snippet exacto que se copiará al portapapeles (sin comillas extra ni texto explicativo alrededor).
   - "title": nombre corto descriptivo en español (máx 40 caracteres).
   - "code": código Unicode principal (ej: "U+2192") o tipo/etiqueta corta (ej: "CSS", "Kaomoji", "Secuencia").
   - "desc": breve explicación de uso (máx 75 caracteres).
4. Incluye entre 4 y 16 items relevantes ordenados de los más útiles/exactos a variantes relacionadas.
5. Si el frontend envía candidatos locales del catálogo ("localMatches"), úsalos como referencia prioritaria si encajan con la petición y complétalos con los mejores símbolos Unicode estándar que conozcas.
6. No inventes códigos Unicode falsos: asegúrate de que cada carácter en "value" corresponde a su "code" real.`;

const AI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Respuesta breve en español explicando lo encontrado.'
    },
    items: {
      type: Type.ARRAY,
      description: 'Lista de símbolos o fragmentos listos para copiar.',
      items: {
        type: Type.OBJECT,
        properties: {
          value: { type: Type.STRING, description: 'Texto o símbolo exacto a copiar.' },
          title: { type: Type.STRING, description: 'Nombre corto en español.' },
          code: { type: Type.STRING, description: 'Código Unicode (U+XXXX) o formato.' },
          desc: { type: Type.STRING, description: 'Descripción corta de uso.' }
        },
        required: ['value', 'title', 'code']
      }
    }
  },
  required: ['reply', 'items']
};

function buildPromptContents(message, history, localMatches) {
  const contents = [];
  if (Array.isArray(history)) {
    for (const h of history.slice(-8)) {
      if (!h || !h.text) continue;
      contents.push({
        role: h.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(h.text).slice(0, 1500) }]
      });
    }
  }

  let userText = String(message || '').trim().slice(0, 2000);
  if (Array.isArray(localMatches) && localMatches.length > 0) {
    const compact = localMatches.slice(0, 18).map(m =>
      `${m.sym || ''} (${m.code || ''}: ${m.name || ''}${m.es ? ' / ' + m.es : ''})`
    ).join(', ');
    userText += `\n\n[Candidatos encontrados en el catálogo local de la app: ${compact}]`;
  }

  contents.push({ role: 'user', parts: [{ text: userText }] });
  return contents;
}

app.post('/api/ai', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY no está configurada en el servidor.'
    });
  }

  const { message, history, localMatches } = req.body || {};
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'El mensaje está vacío.' });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: buildPromptContents(message, history, localMatches),
      config: {
        systemInstruction: AI_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: AI_RESPONSE_SCHEMA
      }
    });

    const rawText = (response.text || '').trim();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { reply: rawText || 'Aquí tienes algunos resultados:', items: [] };
    }

    if (!Array.isArray(parsed.items)) parsed.items = [];
    return res.json({
      reply: typeof parsed.reply === 'string' ? parsed.reply : 'Resultados encontrados:',
      items: parsed.items.filter(it => it && typeof it.value === 'string' && it.value.length > 0)
    });
  } catch (err) {
    console.error('[/api/ai error]', err);
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    return res.status(status).json({
      error: err?.message || 'Error al consultar el asistente de IA.'
    });
  }
});

// Block access to server/config source files
app.use(['/functions', '/server.js', '/package.json', '/package-lock.json', '/.env', '/.env.example', '/metadata.json'], (req, res) => {
  res.status(404).sendFile(path.join(__dirname, '404.html'));
});

// Match Cloudflare Pages _redirects
app.get(['/search.html', '/search'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect(301, '/simbolos.html' + qs);
});

// Match Cloudflare Pages _headers for SW and manifest
app.get('/sw.js', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  next();
});

app.get('/manifest.json', (req, res, next) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  next();
});

// Serve static files from root with pretty URLs (like Cloudflare Pages)
app.use(express.static(__dirname, {
  extensions: ['html', 'htm']
}));

// Fallback to 404.html
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, '404.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
