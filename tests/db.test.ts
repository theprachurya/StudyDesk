import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import clientPromise, { ObjectId, buildNotebookIdQuery, localDB } from "../src/lib/db.ts";

const TEST_DATA_DIR = path.join(process.cwd(), "data");
const TEST_DB_FILE = path.join(TEST_DATA_DIR, "studyquest_db.json");

let hadDataDir = false;
let priorDbContent: string | null = null;

before(() => {
  hadDataDir = fs.existsSync(TEST_DATA_DIR);
  if (fs.existsSync(TEST_DB_FILE)) {
    priorDbContent = fs.readFileSync(TEST_DB_FILE, "utf-8");
  }
});

after(() => {
  if (priorDbContent !== null) {
    fs.writeFileSync(TEST_DB_FILE, priorDbContent, "utf-8");
  } else {
    if (fs.existsSync(TEST_DB_FILE)) {
      fs.unlinkSync(TEST_DB_FILE);
    }
    if (!hadDataDir && fs.existsSync(TEST_DATA_DIR)) {
      try {
        if (fs.readdirSync(TEST_DATA_DIR).length === 0) {
          fs.rmdirSync(TEST_DATA_DIR);
        }
      } catch {
        // Ignore cleanup errors if other files exist
      }
    }
  }
});

describe("LocalDB & Mongo guard behavior", () => {
  it("supports $gte, $lt, $ne, $in, $or, $exists, sort, limit, and projection", async () => {
    const db = (await clientPromise).db();
    const col = db.collection("test_ops");
    await col.deleteMany({});

    await col.insertMany([
      { _id: "op1", group: "alpha", score: 10, tag: "a", optional: "yes" },
      { _id: "op2", group: "beta", score: 25, tag: "b" },
      { _id: "op3", group: "alpha", score: 40, tag: "c", optional: "no" },
      { _id: "op4", group: "gamma", score: 60, tag: "a" },
    ]);

    const rangeRows = await col
      .find({ score: { $gte: 20, $lt: 60 }, group: { $ne: "gamma" } })
      .sort({ score: -1 })
      .project({ _id: 1, score: 1 })
      .toArray();
    assert.deepEqual(
      rangeRows.map((r) => [r._id, r.score]),
      [
        ["op3", 40],
        ["op2", 25],
      ],
    );
    assert.equal("tag" in rangeRows[0], false);

    const inAndOrRows = await col
      .find({
        group: { $in: ["alpha", "gamma"] },
        $or: [{ tag: "a" }, { score: { $gt: 35 } }],
      })
      .sort({ score: 1 })
      .limit(2)
      .toArray();
    assert.deepEqual(
      inAndOrRows.map((r) => r._id),
      ["op1", "op3"],
    );

    const existsRows = await col.find({ optional: { $exists: true } }).toArray();
    assert.deepEqual(
      existsRows.map((r) => r._id).sort(),
      ["op1", "op3"],
    );

    await col.deleteMany({});
  });

  it("supports updateOne with $inc + upsert and updateMany + deleteOne", async () => {
    const db = (await clientPromise).db();
    const col = db.collection("usageCounters");
    const testKey = "test-user-usage:2026-12-02";
    await col.deleteMany({ key: testKey });

    const first = await col.updateOne(
      { key: testKey, userId: "test-user" },
      { $set: { updatedAt: "2026-12-02T00:00:00Z" }, $inc: { count: 1 } },
      { upsert: true },
    );
    assert.equal(first.modifiedCount, 0);
    assert.ok(first.upsertedId);

    const second = await col.updateOne(
      { key: testKey, userId: "test-user" },
      { $set: { updatedAt: "2026-12-02T00:01:00Z" }, $inc: { count: 2 } },
      { upsert: true },
    );
    assert.equal(second.modifiedCount, 1);

    const row = await col.findOne({ key: testKey });
    assert.equal(row?.count, 3);
    assert.equal(row?.userId, "test-user");

    const del = await col.deleteOne({ key: testKey });
    assert.equal(del.deletedCount, 1);
  });

  it("guards against running local JSON DB on Vercel without MONGODB_URI", async () => {
    const prevVercel = process.env.VERCEL;
    const prevMongo = process.env.MONGODB_URI;
    try {
      process.env.VERCEL = "1";
      delete process.env.MONGODB_URI;

      assert.throws(() => localDB.collection("users"), /MONGODB_URI/i);

      const db = (await clientPromise).db();
      await assert.rejects(
        () => db.collection("users").findOne({ email: "nobody@example.com" }),
        /MONGODB_URI/i,
      );
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevMongo === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = prevMongo;
    }
  });

  it("validates ObjectId and builds scoped notebook queries", () => {
    const generated = new ObjectId();
    assert.equal(ObjectId.isValid(generated.toString()), true);
    assert.equal(ObjectId.isValid("  "), false);
    assert.equal(ObjectId.isValid(null), false);

    assert.deepEqual(buildNotebookIdQuery("user-1", "nb-9"), {
      userId: "user-1",
      _id: "nb-9",
    });
  });

  it("clones returned docs to prevent in-memory leaks, skips missing fields on $lt/$gt, matches array membership, and reports matchedCount", async () => {
    const db = (await clientPromise).db();
    const col = db.collection("test_edge_cases");
    await col.deleteMany({});

    await col.insertMany([
      { _id: "e1", tags: ["Systems", "Algorithms"], score: 10 },
      { _id: "e2", tags: ["Math"] }, // missing score
    ]);

    // Missing field must not satisfy $lt / $gt
    const ltRows = await col.find({ score: { $lt: 50 } }).toArray();
    assert.deepEqual(ltRows.map((r) => r._id), ["e1"]);

    // Scalar query matches array element
    const tagMatch = await col.find({ tags: "Algorithms" }).toArray();
    assert.deepEqual(tagMatch.map((r) => r._id), ["e1"]);

    // Mutating returned doc must not corrupt stored state
    const doc = await col.findOne({ _id: "e1" });
    assert.ok(doc);
    (doc.tags as string[]).push("Corrupted");
    const reread = await col.findOne({ _id: "e1" });
    assert.deepEqual(reread?.tags, ["Systems", "Algorithms"]);

    // matchedCount returned on updateOne
    const upd = await col.updateOne({ _id: "e1" }, { $set: { score: 20 } });
    assert.equal(upd.matchedCount, 1);
    const miss = await col.updateOne({ _id: "missing" }, { $set: { score: 20 } });
    assert.equal(miss.matchedCount, 0);

    await col.deleteMany({});
  });
});
