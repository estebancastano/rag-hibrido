// 05-busqueda-hibrida.ts
import "dotenv/config";
import { Client } from "pg";
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY no está configurada");

const ai = new GoogleGenAI({ apiKey });

const client = new Client({
  host: "localhost",
  port: 5432,
  user: "postgres",
  password: "Esteban123",
  database: "rag_db",
});

const textoManual = `
Política de Devoluciones: Todos los productos electrónicos tienen una garantía de 30 días calendario. 
Para aplicar, el cliente debe presentar la factura original y el empaque sin daños físicos. 
Los accesorios como cables o cargadores no tienen cambio por mal uso. 
El reembolso tardará entre 5 y 10 días hábiles al método de pago original.
Código de error ERR_504: Ocurre cuando la pasarela de pagos tarda más de 15 segundos en responder.
`;

function dividirEnChunks(texto: string, tamanoChunk: number, solapamiento: number): string[] {
  const limpio = texto.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  let inicio = 0;

  while (inicio < limpio.length) {
    chunks.push(limpio.slice(inicio, inicio + tamanoChunk));
    inicio += tamanoChunk - solapamiento;
  }
  return chunks;
}

// Función para convertir cualquier texto en un vector de 768 números
async function generarEmbedding(texto: string): Promise<string> {
  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: texto,
    config: { outputDimensionality: 768 },
  });

  const valores = response.embeddings?.[0]?.values;
  if (!valores) throw new Error("No se pudo generar el embedding");

  // pgvector espera el formato '[0.123, -0.456, ...]'
  return `[${valores.join(",")}]`;
}

async function run() {
  await client.connect();
  await client.query("TRUNCATE TABLE chunks RESTART IDENTITY;");

  // 1. Indexamos fragmentos con su vector
  const fragmentos = dividirEnChunks(textoManual, 140, 25);
  console.log("⏳ Generando embeddings y guardando en PostgreSQL...");

  for (const texto of fragmentos) {
    const vectorStr = await generarEmbedding(texto);
    await client.query(
      "INSERT INTO chunks (contenido, embedding) VALUES ($1, $2::vector)",
      [texto, vectorStr]
    );
  }
  console.log(`✅ ${fragmentos.length} fragmentos indexados con vectores.\n`);

  // 2. Probamos una pregunta SIN palabras exactas del manual (sinónimos)
  const pregunta = "cuándo me devuelven la plata si regreso un aparato";
  const vectorPregunta = await generarEmbedding(pregunta);

  const terminosOr = pregunta
    .toLowerCase()
    .replace(/[^\w\sáéíóúñ]/g, "")
    .split(/\s+/)
    .filter((p) => p.length > 3)
    .join(" | ");

  // 3. Consulta Híbrida con Reciprocal Rank Fusion (RRF)
  const res = await client.query(
    `
    WITH busqueda_lexica AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank(busqueda_texto, to_tsquery('spanish', $1)) DESC) AS rank_lexico
      FROM chunks
      WHERE busqueda_texto @@ to_tsquery('spanish', $1)
      LIMIT 10
    ),
    busqueda_semantica AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> $2::vector ASC) AS rank_semantico
      FROM chunks
      ORDER BY embedding <=> $2::vector ASC
      LIMIT 10
    )
    SELECT 
      c.id,
      c.contenido,
      COALESCE(1.0 / (60 + l.rank_lexico), 0.0) + COALESCE(1.0 / (60 + s.rank_semantico), 0.0) AS puntaje_rrf,
      l.rank_lexico,
      s.rank_semantico
    FROM chunks c
    LEFT JOIN busqueda_lexica l ON c.id = l.id
    LEFT JOIN busqueda_semantica s ON c.id = s.id
    WHERE l.id IS NOT NULL OR s.id IS NOT NULL
    ORDER BY puntaje_rrf DESC
    LIMIT 3;
    `,
    [terminosOr, vectorPregunta]
  );

  console.log(`🔍 Pregunta: "${pregunta}"`);
  console.table(res.rows);

  await client.end();
}

run().catch(console.error);