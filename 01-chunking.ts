// 01-chunking.ts
const textoManual = `
Política de Devoluciones: Todos los productos electrónicos tienen una garantía de 30 días calendario. 
Para aplicar, el cliente debe presentar la factura original y el empaque sin daños físicos. 
Los accesorios como cables o cargadores no tienen cambio por mal uso. 
El reembolso tardará entre 5 y 10 días hábiles al método de pago original.
`;

function dividirEnChunks(texto: string, tamanoChunk: number, solapamiento: number): string[] {
  const limpio = texto.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  let inicio = 0;

  while (inicio < limpio.length) {
    const fin = inicio + tamanoChunk;
    chunks.push(limpio.slice(inicio, fin));
    inicio += tamanoChunk - solapamiento;
  }

  return chunks;
}

const fragmentos = dividirEnChunks(textoManual, 120, 20);
console.log("Total de fragmentos:", fragmentos.length);
fragmentos.forEach((f, i) => console.log(`[Chunk ${i}]: ${f}`));