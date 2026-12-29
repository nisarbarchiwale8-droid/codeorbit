import { config } from '../config.js';
import { FileStore } from './fileStore.js';

export async function createStore() {
  if (config.mongoUri) {
    const { MongoStore } = await import('./mongoStore.js');
    const store = new MongoStore(config.mongoUri);
    await store.init();
    return store;
  }
  if (process.env.RENDER) {
    console.warn('[store] WARNING: MONGODB_URI is not set on Render. Render\'s free plan wipes local files on every restart, '
      + 'so accounts, rooms and progress will be LOST. Set MONGODB_URI in the Render dashboard.');
  }
  const store = new FileStore(config.dataDir);
  await store.init();
  console.log('[store] MONGODB_URI not set — using file store at server/data/db.json');
  return store;
}
