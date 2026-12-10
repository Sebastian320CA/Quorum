import { createApp } from './app.js';
import { config, configError } from './config.js';
import { connectDb } from './db/index.js';

if (configError) {
  console.error(configError);
  process.exit(1);
}

const db = await connectDb();
const app = createApp(db);

const server = app.listen(config.port, () => {
  console.log(`Quorum API escuchando en http://localhost:${config.port} (base de datos: ${db.kind})`);
  if (db.kind === 'pglite') {
    console.log('Sin DATABASE_URL: usando PostgreSQL embebido (PGlite) en', config.dataDir);
  }
});

async function shutdown() {
  server.close();
  await db.close().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
