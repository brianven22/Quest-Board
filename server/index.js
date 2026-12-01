import { openDb } from './db.js';
import { createApp } from './app.js';
import { ensureSampleGroup } from './seed.js';

const DB_PATH = process.env.DB_PATH || 'data/quest-board.db';
const PORT = Number(process.env.PORT || 3001);

const db = openDb(DB_PATH);
const seeded = ensureSampleGroup(db);
const app = createApp(db, { serveClient: true });

app.listen(PORT, () => {
  console.log(`The Quest Board is listening on http://localhost:${PORT} (db: ${DB_PATH}${seeded ? ', sample group created' : ''})`);
});
