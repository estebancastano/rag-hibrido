// 03-guardar-y-buscar.ts
import { Client } from "pg";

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

function dividirOracionesPorPalabras(oracion: string, maxChars: number): string[] {
  const palabras = oracion.split(/\s+/).filter(Boolean);
  const partes: string[] = [];
  let actual = "";

  for (const palabra of palabras) {
    const siguiente = actual ? `${actual} ${palabra}` : palabra;
    if (siguiente.length > maxChars && actual) {
      partes.push(actual);
      actual = palabra;
    } else {
      actual = siguiente;
    }
  }

  if (actual) partes.push(actual);
  return partes;
}

function obtenerSolapamientoPalabras(texto: string, maxSolapamiento: number): string {
  if (maxSolapamiento <= 0 || !texto) return "";

  const palabras = texto.split(/\s+/).filter(Boolean);
  const elegidas: string[] = [];
  let longitud = 0;

  for (let i = palabras.length - 1; i >= 0; i--) {
    const palabra = palabras[i];
    const suma = elegidas.length > 0 ? palabra.length + 1 : palabra.length;

    if (longitud + suma > maxSolapamiento && elegidas.length > 0) {
      break;
    }

    elegidas.unshift(palabra);
    longitud += suma;
  }

  return elegidas.join(" ");
}

function dividirEnChunks(
  texto: string,
  tamanoChunk: number,
  solapamiento: number,
): string[] {
  const normalizado = texto.replace(/\r\n/g, "\n").trim();
  if (!normalizado) return [];

  // 1. Separar en párrafos y luego en oraciones completas
  const unidades: string[] = [];
  for (const parrafo of normalizado.split(/\n\s*\n/)) {
    const oraciones = parrafo
      .trim()
      .match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [parrafo.trim()];

    for (const oracion of oraciones) {
      const limpia = oracion.replace(/\s+/g, " ").trim();
      if (!limpia) continue;

      if (limpia.length > tamanoChunk) {
        unidades.push(...dividirOracionesPorPalabras(limpia, tamanoChunk));
      } else {
        unidades.push(limpia);
      }
    }
  }

  // 2. Agrupar respetando tamanoChunk y aplicando solapamiento por palabras completas
  const chunks: string[] = [];
  let partesActuales: string[] = [];
  let largoActual = 0;

  for (const unidad of unidades) {
    const separador = partesActuales.length > 0 ? 1 : 0;

    if (largoActual + separador + unidad.length > tamanoChunk && partesActuales.length > 0) {
      const chunkListo = partesActuales.join(" ").trim();
      chunks.push(chunkListo);

      const overlap = obtenerSolapamientoPalabras(chunkListo, solapamiento);
      partesActuales = overlap ? [overlap] : [];
      largoActual = overlap ? overlap.length : 0;
    }

    // Evita exceder tamanoChunk si el overlap + la nueva unidad lo superan
    if (partesActuales.length > 0 && largoActual + 1 + unidad.length > tamanoChunk) {
      partesActuales = [];
      largoActual = 0;
    }

    partesActuales.push(unidad);
    largoActual += (partesActuales.length > 1 ? 1 : 0) + unidad.length;
  }

  if (partesActuales.length > 0) {
    chunks.push(partesActuales.join(" ").trim());
  }

  return chunks;
}

async function run() {
  await client.connect();

  // Limpiamos e insertamos los fragmentos
  await client.query("TRUNCATE TABLE chunks RESTART IDENTITY;");
  const fragmentos = dividirEnChunks(textoManual, 130, 25);

  for (const texto of fragmentos) {
    await client.query("INSERT INTO chunks (contenido) VALUES ($1)", [texto]);
  }
  console.log(
    `📥 Se guardaron ${fragmentos.length} fragmentos en PostgreSQL.\n`,
  );

  // Probamos la búsqueda por palabras clave
  const pregunta = "cuánto tarda el reembolso del pago";
  const terminosOr = pregunta
    .toLowerCase()
    .replace(/[^\w\sáéíóúñ]/g, "")
    .split(/\s+/)
    .filter((p) => p.length > 3) // quitamos palabras cortas como "el", "del", "qué"
    .join(" | ");

  const res = await client.query(
    `
    SELECT 
      id, 
      contenido, 
      ts_rank(busqueda_texto, to_tsquery('spanish', $1)) AS puntaje
    FROM chunks
    WHERE busqueda_texto @@ to_tsquery('spanish', $1)
    ORDER BY puntaje DESC;
    `,
    [terminosOr],
  );

  console.log(`🔍 Resultados para: "${pregunta}"`);
  console.table(res.rows);

  await client.end();
}

run().catch(console.error);