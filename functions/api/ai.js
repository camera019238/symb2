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

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'Respuesta breve en español explicando lo encontrado.'
    },
    items: {
      type: 'ARRAY',
      description: 'Lista de símbolos o fragmentos listos para copiar.',
      items: {
        type: 'OBJECT',
        properties: {
          value: { type: 'STRING', description: 'Texto o símbolo exacto a copiar.' },
          title: { type: 'STRING', description: 'Nombre corto en español.' },
          code: { type: 'STRING', description: 'Código Unicode (U+XXXX) o formato.' },
          desc: { type: 'STRING', description: 'Descripción corta de uso.' }
        },
        required: ['value', 'title', 'code']
      }
    }
  },
  required: ['reply', 'items']
};

function buildContents(message, history, localMatches) {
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

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const apiKey = env?.GEMINI_API_KEY;

  if (!apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY no está configurada en Cloudflare Pages.' },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Cuerpo JSON inválido.' }, { status: 400 });
  }

  const { message, history, localMatches } = body || {};
  if (!message || typeof message !== 'string' || !message.trim()) {
    return Response.json({ error: 'El mensaje está vacío.' }, { status: 400 });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(apiKey)}`;
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build'
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
        contents: buildContents(message, history, localMatches),
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA
        }
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return Response.json(
        { error: data?.error?.message || `Error de Gemini (${upstream.status})` },
        { status: upstream.status }
      );
    }

    const rawText = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { reply: rawText || 'Resultados encontrados:', items: [] };
    }

    if (!Array.isArray(parsed.items)) parsed.items = [];
    return Response.json({
      reply: typeof parsed.reply === 'string' ? parsed.reply : 'Resultados encontrados:',
      items: parsed.items.filter(it => it && typeof it.value === 'string' && it.value.length > 0)
    });
  } catch (err) {
    return Response.json(
      { error: err?.message || 'Error interno en la función IA.' },
      { status: 500 }
    );
  }
}
