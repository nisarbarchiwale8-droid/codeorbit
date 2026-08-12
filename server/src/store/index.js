import { config } from '../config.js';
import { FileStore } from './fileStore.js';

export async function createStore() {
  if (config.mongoUri) {
    const { MongoStore } = await import('./mongoStore.js');
    const store = new MongoStore(config.mongoUri);
    await store.init();
    return store;
  }
  const store = new FileStore(config.dataDir);
  await store.init();
  console.log('[store] MONGODB_URI not set — using file store at server/data/db.json');
  return store;
}
