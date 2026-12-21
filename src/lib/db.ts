import { Db, MongoClient } from "mongodb";

const dbName = process.env.MONGODB_DB || "gomii";

declare global {
  // eslint-disable-next-line no-var
  var _gomiiMongo: Promise<MongoClient> | undefined;
}

/** Connects on first use, so builds and imports never open a socket. */
function client(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is missing. Copy .env.local.example to .env.local and fill it in.");
  }
  if (!global._gomiiMongo) {
    global._gomiiMongo = new MongoClient(uri).connect().catch((err) => {
      global._gomiiMongo = undefined;
      throw err;
    });
  }
  return global._gomiiMongo;
}

let indexesReady = false;

export async function getDb(): Promise<Db> {
  const c = await client();
  const db = c.db(dbName);
  if (!indexesReady) {
    indexesReady = true;
    await Promise.all([
      db.collection("users").createIndex({ email: 1 }, { unique: true }),
      db.collection("users").createIndex({ username: 1 }, { unique: true }),
      db.collection("tasks").createIndex({ userId: 1, category: 1 }),
      db.collection("completions").createIndex({ userId: 1, completedAt: -1 }),
      db.collection("completions").createIndex({ userId: 1, taskKey: 1, completedAt: -1 }),
      db.collection("completions").createIndex({ userId: 1, repeat: 1, completedAt: -1 }),
      db.collection("goals").createIndex({ userId: 1 }),
      db.collection("categories").createIndex({ userId: 1 }),
      db.collection("friendships").createIndex({ requester: 1, recipient: 1 }, { unique: true }),
      db.collection("friendships").createIndex({ recipient: 1, status: 1 }),
      db.collection("cheers").createIndex({ completionId: 1, fromUserId: 1 }, { unique: true }),
      db.collection("cheers").createIndex({ toUserId: 1 }),
      db.collection("books").createIndex({ key: 1 }, { unique: true }),
    ]).catch(() => undefined);
  }
  return db;
}
