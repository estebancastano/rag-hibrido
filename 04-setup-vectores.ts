// 04-setup-vectores.ts
import { Client } from "pg";

const client = new Client({
  host: "localhost",
  port: 5432,
  user: "postgres",
  password: "Esteban123",
  database: "rag_db",
});

async function setupVectores() {
  await client.connect();

  // Agregamos la columna embedding de 768 dimensiones.
  await client.query(`
    ALTER TABLE chunks 
    ADD COLUMN IF NOT EXISTS embedding vector(768);
  `);

  // Índice HNSW usando distancia de coseno (<=>)
  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_chunks_embedding 
    ON chunks USING hnsw (embedding vector_cosine_ops);
  `);

  console.log("✅ Columna 'embedding' e índice HNSW listos.");
  await client.end();
}

setupVectores().catch(console.error);