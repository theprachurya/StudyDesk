import fs from "fs";
import path from "path";
import crypto from "crypto";
import { MongoClient, type Collection, type Document, type Filter, type FindCursor, type UpdateFilter } from "mongodb";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "studyquest_db.json");

export type Query = Record<string, unknown>;
type SortOrder = Record<string, 1 | -1>;
type Projection = Record<string, number>;

export type UpdateSpec<T> = {
  $set?: Partial<T>;
  $inc?: Record<string, number>;
};

interface FindChain<T> {
  sort(sortOrder: SortOrder): FindChain<T>;
  limit(count: number): FindChain<T>;
  project(projection: Projection): FindChain<T>;
  toArray(): Promise<T[]>;
}

interface CollectionLike<T extends Document = Document> {
  find(query?: Query): FindChain<T>;
  findOne(query?: Query): Promise<T | null>;
  insertOne(doc: Partial<T>): Promise<{ insertedId: string }>;
  insertMany(docs: Partial<T>[]): Promise<{ insertedIds: Record<number, string>; insertedCount: number }>;
  updateOne(
    query: Query,
    update: UpdateSpec<T>,
    options?: { upsert?: boolean },
  ): Promise<{ matchedCount: number; modifiedCount: number; upsertedId?: string }>;
  updateMany(query: Query, update: UpdateSpec<T>): Promise<{ matchedCount: number; modifiedCount: number }>;
  deleteOne(query: Query): Promise<{ deletedCount: number }>;
  deleteMany(query: Query): Promise<{ deletedCount: number }>;
}

function getFieldValue(doc: Record<string, unknown>, key: string): unknown {
  if (!key.includes(".")) return doc[key];
  let curr: unknown = doc;
  for (const part of key.split(".")) {
    if (curr === null || curr === undefined || typeof curr !== "object") return undefined;
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

function toComparable(value: unknown): string | number {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return value;
  return String(value ?? "");
}

function applyUpdate<T extends Document>(doc: T, update: UpdateSpec<T>): T {
  const next: Record<string, unknown> = structuredClone(doc);
  if (update.$set) {
    Object.assign(next, structuredClone(update.$set));
  }
  if (update.$inc) {
    for (const [field, delta] of Object.entries(update.$inc)) {
      const current = typeof next[field] === "number" ? (next[field] as number) : 0;
      next[field] = current + delta;
    }
  }
  return next as T;
}

class LocalCollection<T extends Document = Document> implements CollectionLike<T> {
  private name: string;
  private db: LocalDB;

  constructor(name: string, db: LocalDB) {
    this.name = name;
    this.db = db;
  }

  private getDocs(): T[] {
    const data = this.db.getData();
    if (!Array.isArray(data[this.name])) {
      data[this.name] = [];
    }
    return data[this.name] as T[];
  }

  private matches(doc: Record<string, unknown>, query: Query): boolean {
    for (const key of Object.keys(query)) {
      const condition = query[key];

      if (key === "$or" && Array.isArray(condition)) {
        const matchesAny = condition.some((subQuery) =>
          subQuery && typeof subQuery === "object"
            ? this.matches(doc, subQuery as Query)
            : false,
        );
        if (!matchesAny) return false;
        continue;
      }

      const rawVal = getFieldValue(doc, key);

      if (
        condition &&
        typeof condition === "object" &&
        !Array.isArray(condition) &&
        !(condition instanceof Date) &&
        Object.keys(condition).some((k) => k.startsWith("$"))
      ) {
        const op = condition as Record<string, unknown>;
        const isMissing = rawVal === undefined || rawVal === null;
        if ("$gte" in op && (isMissing || toComparable(rawVal) < toComparable(op.$gte))) return false;
        if ("$gt" in op && (isMissing || toComparable(rawVal) <= toComparable(op.$gt))) return false;
        if ("$lte" in op && (isMissing || toComparable(rawVal) > toComparable(op.$lte))) return false;
        if ("$lt" in op && (isMissing || toComparable(rawVal) >= toComparable(op.$lt))) return false;
        if ("$ne" in op && toComparable(rawVal) === toComparable(op.$ne)) return false;
        if ("$in" in op && Array.isArray(op.$in)) {
          const inList = op.$in as unknown[];
          const matchesIn = Array.isArray(rawVal)
            ? rawVal.some((elem) => inList.some((item) => item === elem || String(item) === String(elem)))
            : inList.some((item) => item === rawVal || String(item) === String(rawVal));
          if (!matchesIn) return false;
        }
        if ("$eq" in op && rawVal !== op.$eq) return false;
        if ("$exists" in op) {
          const exists = rawVal !== undefined;
          if (Boolean(op.$exists) !== exists) return false;
        }
      } else if (Array.isArray(rawVal) && !Array.isArray(condition)) {
        const queryVal = condition === undefined || condition === null ? condition : String(condition);
        if (!rawVal.some((item) => (item === undefined || item === null ? item === queryVal : String(item) === queryVal))) {
          return false;
        }
      } else {
        if (condition === null || condition === undefined) {
          if (rawVal !== null && rawVal !== undefined) return false;
        } else {
          const docVal = rawVal === null || rawVal === undefined ? undefined : String(rawVal instanceof Date ? rawVal.toISOString() : rawVal);
          const queryVal = String(condition instanceof Date ? condition.toISOString() : condition);
          if (docVal !== queryVal) return false;
        }
      }
    }
    return true;
  }

  find(query: Query = {}): FindChain<T> {
    const all = this.getDocs();
    const filtered =
      Object.keys(query).length === 0 ? [...all] : all.filter((d) => this.matches(d, query));
    let sortOrder: SortOrder | undefined;
    let limitCount: number | undefined;
    let projection: Projection | undefined;

    const chain: FindChain<T> = {
      sort: (order) => {
        sortOrder = order;
        return chain;
      },
      limit: (count) => {
        limitCount = count;
        return chain;
      },
      project: (fields) => {
        projection = fields;
        return chain;
      },
      toArray: async () => {
        let res = [...filtered];
        if (sortOrder) {
          const sortKeys = Object.keys(sortOrder);
          res.sort((a, b) => {
            for (const key of sortKeys) {
              const dir = sortOrder![key];
              const va = toComparable((a as Record<string, unknown>)[key]);
              const vb = toComparable((b as Record<string, unknown>)[key]);
              if (va < vb) return -1 * dir;
              if (va > vb) return 1 * dir;
            }
            return 0;
          });
        }
        if (limitCount !== undefined) {
          res = res.slice(0, limitCount);
        }
        if (projection) {
          res = res.map((doc) => {
            const out: Record<string, unknown> = {};
            const include = Object.values(projection!).some((v) => v === 1);
            if (include) {
              for (const k of Object.keys(projection!)) {
                if (projection![k] === 1) out[k] = (doc as Record<string, unknown>)[k];
              }
              if (projection!._id !== 0) out._id = (doc as Record<string, unknown>)._id;
            } else {
              Object.assign(out, doc);
              for (const k of Object.keys(projection!)) {
                if (projection![k] === 0) delete out[k];
              }
            }
            return out as T;
          });
        }
        return res.map((d) => structuredClone(d));
      },
    };
    return chain;
  }

  async findOne(query: Query = {}): Promise<T | null> {
    const all = this.getDocs();
    const found = all.find((d) => this.matches(d, query));
    return found ? structuredClone(found) : null;
  }

  async insertOne(doc: Partial<T>): Promise<{ insertedId: string }> {
    const all = this.getDocs();
    const id = (doc._id ? String(doc._id) : undefined) || crypto.randomUUID().replace(/-/g, "").slice(0, 24);
    const newDoc = structuredClone({ ...doc, _id: id }) as unknown as T;
    all.push(newDoc);
    this.db.save();
    return { insertedId: id };
  }

  async insertMany(docs: Partial<T>[]): Promise<{ insertedIds: Record<number, string>; insertedCount: number }> {
    const all = this.getDocs();
    const insertedIds: Record<number, string> = {};
    docs.forEach((doc, idx) => {
      const id = (doc._id ? String(doc._id) : undefined) || crypto.randomUUID().replace(/-/g, "").slice(0, 24);
      const newDoc = structuredClone({ ...doc, _id: id }) as unknown as T;
      all.push(newDoc);
      insertedIds[idx] = id;
    });
    this.db.save();
    return { insertedIds, insertedCount: docs.length };
  }

  async updateOne(
    query: Query,
    update: UpdateSpec<T>,
    options?: { upsert?: boolean },
  ): Promise<{ matchedCount: number; modifiedCount: number; upsertedId?: string }> {
    const all = this.getDocs();
    const idx = all.findIndex((d) => this.matches(d, query));
    if (idx !== -1) {
      all[idx] = applyUpdate(all[idx], update);
      this.db.save();
      return { matchedCount: 1, modifiedCount: 1 };
    }
    if (options?.upsert) {
      const base: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(query)) {
        if (!k.startsWith("$") && (typeof v !== "object" || v === null)) {
          base[k] = v;
        }
      }
      const created = applyUpdate(base as T, update);
      const { insertedId } = await this.insertOne(created);
      return { matchedCount: 0, modifiedCount: 0, upsertedId: insertedId };
    }
    return { matchedCount: 0, modifiedCount: 0 };
  }

  async updateMany(query: Query, update: UpdateSpec<T>): Promise<{ matchedCount: number; modifiedCount: number }> {
    const all = this.getDocs();
    let count = 0;
    for (let i = 0; i < all.length; i++) {
      if (this.matches(all[i], query)) {
        all[i] = applyUpdate(all[i], update);
        count++;
      }
    }
    if (count > 0) {
      this.db.save();
    }
    return { matchedCount: count, modifiedCount: count };
  }

  async deleteOne(query: Query): Promise<{ deletedCount: number }> {
    const all = this.getDocs();
    const idx = all.findIndex((d) => this.matches(d, query));
    if (idx !== -1) {
      all.splice(idx, 1);
      this.db.save();
      return { deletedCount: 1 };
    }
    return { deletedCount: 0 };
  }

  async deleteMany(query: Query): Promise<{ deletedCount: number }> {
    const all = this.getDocs();
    const remaining = all.filter((d) => !this.matches(d, query));
    const deletedCount = all.length - remaining.length;
    this.db.getData()[this.name] = remaining;
    if (deletedCount > 0) {
      this.db.save();
    }
    return { deletedCount };
  }
}

const DEFAULT_COLLECTIONS: Record<string, Document[]> = {
  users: [],
  notebooks: [],
  sourceFiles: [],
  studyMaterials: [],
  chunks: [],
  topics: [],
  flashcards: [],
  assignments: [],
  quizAttempts: [],
  gradeCourses: [],
  pomodoroSessions: [],
  studyEvents: [],
  journalEntries: [],
  qaMessages: [],
  usageCounters: [],
};

class LocalDB {
  private data: Record<string, Document[]> = {};
  private loaded = false;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, "utf-8");
        const parsed = JSON.parse(raw) as Record<string, Document[]>;
        this.data = { ...DEFAULT_COLLECTIONS, ...parsed };
      } else {
        this.data = structuredClone(DEFAULT_COLLECTIONS);
        this.save();
      }
    } catch (err) {
      console.error("LocalDB load error, initializing fresh DB:", err);
      this.data = structuredClone(DEFAULT_COLLECTIONS);
    }
    this.loaded = true;
  }

  getData() {
    if (!this.loaded) this.load();
    return this.data;
  }

  save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.data, null, 2), "utf-8");
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.error("LocalDB save error:", err);
    }
  }

  collection<T extends Document = Document>(name: string): LocalCollection<T> {
    return new LocalCollection<T>(name, this);
  }
}

class MongoCollection<T extends Document = Document> implements CollectionLike<T> {
  private readonly name: string;

  constructor(name: string) {
    this.name = name;
  }

  private async getCollection(): Promise<Collection<T>> {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error("MONGODB_URI is required when InkQuest runs on Vercel.");
    }

    const client = await getMongoClient(uri);
    return client.db(process.env.MONGODB_DB || "studyquest").collection<T>(this.name);
  }

  find(query: Query = {}): FindChain<T> {
    let sortOrder: SortOrder | undefined;
    let limitCount: number | undefined;
    let projection: Projection | undefined;
    const chain: FindChain<T> = {
      sort: (order) => {
        sortOrder = order;
        return chain;
      },
      limit: (count) => {
        limitCount = count;
        return chain;
      },
      project: (fields) => {
        projection = fields;
        return chain;
      },
      toArray: async () => {
        const collection = await this.getCollection();
        const cursor = collection.find(query as Filter<T>) as unknown as FindCursor<T>;
        if (sortOrder) cursor.sort(sortOrder);
        if (limitCount !== undefined) cursor.limit(limitCount);
        if (projection) cursor.project(projection);
        return cursor.toArray();
      },
    };
    return chain;
  }

  async findOne(query: Query = {}): Promise<T | null> {
    return (await this.getCollection()).findOne(query as Filter<T>) as Promise<T | null>;
  }

  async insertOne(doc: Partial<T>): Promise<{ insertedId: string }> {
    const _id = doc._id || crypto.randomUUID().replace(/-/g, "").slice(0, 24);
    const insertDoc = { ...doc, _id } as unknown as Parameters<Collection<T>["insertOne"]>[0];
    const result = await (await this.getCollection()).insertOne(insertDoc);
    return { insertedId: String(result.insertedId) };
  }

  async insertMany(docs: Partial<T>[]): Promise<{ insertedIds: Record<number, string>; insertedCount: number }> {
    const documents = docs.map((doc) => ({
      ...doc,
      _id: doc._id || crypto.randomUUID().replace(/-/g, "").slice(0, 24),
    })) as unknown as Parameters<Collection<T>["insertMany"]>[0];
    const result = await (await this.getCollection()).insertMany(documents);
    return {
      insertedIds: Object.fromEntries(
        Object.entries(result.insertedIds).map(([index, id]) => [Number(index), String(id)]),
      ),
      insertedCount: result.insertedCount,
    };
  }

  async updateOne(
    query: Query,
    update: UpdateSpec<T>,
    options?: { upsert?: boolean },
  ): Promise<{ matchedCount: number; modifiedCount: number; upsertedId?: string }> {
    const result = await (await this.getCollection()).updateOne(
      query as Filter<T>,
      update as UpdateFilter<T>,
      options,
    );
    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedId: result.upsertedId ? String(result.upsertedId) : undefined,
    };
  }

  async updateMany(query: Query, update: UpdateSpec<T>): Promise<{ matchedCount: number; modifiedCount: number }> {
    const result = await (await this.getCollection()).updateMany(
      query as Filter<T>,
      update as UpdateFilter<T>,
    );
    return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount };
  }

  async deleteOne(query: Query): Promise<{ deletedCount: number }> {
    const result = await (await this.getCollection()).deleteOne(query as Filter<T>);
    return { deletedCount: result.deletedCount };
  }

  async deleteMany(query: Query): Promise<{ deletedCount: number }> {
    const result = await (await this.getCollection()).deleteMany(query as Filter<T>);
    return { deletedCount: result.deletedCount };
  }
}

type GlobalDBState = typeof globalThis & {
  _localDB?: LocalDB;
  _mongoClientPromise?: Promise<MongoClient>;
};

const globalDBState = globalThis as GlobalDBState;

function getMongoClient(uri: string): Promise<MongoClient> {
  if (!globalDBState._mongoClientPromise) {
    globalDBState._mongoClientPromise = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 10_000,
    })
      .connect()
      .catch((err) => {
        globalDBState._mongoClientPromise = undefined;
        throw err;
      });
  }
  return globalDBState._mongoClientPromise;
}

function getLocalDB(): LocalDB {
  if (process.env.VERCEL === "1") {
    throw new Error("Configure MONGODB_URI in Vercel before using InkQuest.");
  }
  if (!globalDBState._localDB) globalDBState._localDB = new LocalDB();
  return globalDBState._localDB;
}

export const localDB = {
  collection<T extends Document = Document>(name: string): LocalCollection<T> {
    return getLocalDB().collection<T>(name);
  },
};

const appDatabase = {
  collection<T extends Document = Document>(name: string): CollectionLike<T> {
    if (process.env.MONGODB_URI || process.env.VERCEL === "1") {
      return new MongoCollection<T>(name);
    }
    return getLocalDB().collection<T>(name);
  },
};

export class LocalMongoClient {
  db() {
    return appDatabase;
  }
}

const client = new LocalMongoClient();
const clientPromise = Promise.resolve(client);

export class ObjectId {
  private id: string;
  constructor(id?: string) {
    this.id = id || crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  }
  toString(): string {
    return this.id;
  }
  static isValid(id: unknown): boolean {
    return typeof id === "string" && id.trim().length > 0;
  }
}

export function buildNotebookIdQuery(userId: string, id: string): Query {
  return { userId, _id: id };
}

export default clientPromise;
