// 02-setup-db.ts
import { Client } from "pg";

const client = new Client({
  host: "localhost",
  port: 5432,
  user: "postgres",
  password: "Esteban123",
  database: "rag_db",
});

async function setup() {
  await client.connect();

  // 1. Activamos la extensión pgvector (la usaremos mañana)
  await client.query(`CREATE EXTENSION IF NOT EXISTS vector;`);

  // 2. Creamos la tabla con columna generada automáticamente para búsqueda en español
  await client.query(`
    DROP TABLE IF EXISTS chunks;
    CREATE TABLE chunks (
      id SERIAL PRIMARY KEY,
      contenido TEXT NOT NULL,
      busqueda_texto TSVECTOR GENERATED ALWAYS AS (to_tsvector('spanish', contenido)) STORED
    );
  `);

  // 3. Creamos un índice GIN para que las búsquedas por texto vuelen
  await client.query(`
    CREATE INDEX idx_chunks_busqueda ON chunks USING GIN (busqueda_texto);
  `);

  console.log("✅ Tabla 'chunks' e índice GIN creados correctamente.");
  await client.end();
}

setup().catch(console.error);