import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  ExtractedFlightSchema,
  FlightLegSchema,
  InboxAccountSchema,
  MessageRefSchema,
  TripSchema,
  type PersistenceRepository,
} from '../shared/contracts';

const TABLES = ['accounts', 'message_refs', 'extractions', 'legs', 'trips', 'secrets'] as const;
export type Table = (typeof TABLES)[number];

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  for (const t of TABLES)
    db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, body TEXT NOT NULL)`);
  return db;
}

function transaction(db: DatabaseSync, work: () => void): void {
  db.exec('BEGIN');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function store<S extends z.ZodType>(
  db: DatabaseSync,
  table: Table,
  schema: S,
  id: (v: z.infer<S>) => string,
) {
  const upsert = db.prepare(
    `INSERT INTO ${table} (id, body) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
  );
  const all = db.prepare(`SELECT body FROM ${table} ORDER BY id`);
  const write = (values: z.infer<S>[]) => {
    for (const v of values) upsert.run(id(v), JSON.stringify(schema.parse(v)));
  };
  return {
    replace: (values: z.infer<S>[]) =>
      transaction(db, () => {
        db.exec(`DELETE FROM ${table}`);
        write(values);
      }),
    list: (): z.infer<S>[] =>
      all.all().map((row) => schema.parse(JSON.parse(String(row['body']))) as z.infer<S>),
    save: (values: z.infer<S>[]) => transaction(db, () => write(values)),
  };
}

export function createSqliteRepository(db: DatabaseSync): PersistenceRepository {
  const accounts = store(db, 'accounts', InboxAccountSchema, (a) => a.accountId);
  const refs = store(db, 'message_refs', MessageRefSchema, (m) => `${m.accountId}:${m.messageId}`);
  const extractions = store(db, 'extractions', ExtractedFlightSchema, (e) => e.extractionId);
  const legs = store(db, 'legs', FlightLegSchema, (l) => l.id);
  const trips = store(db, 'trips', TripSchema, (t) => t.id);

  return {
    listAccounts: async () => accounts.list(),
    saveAccount: async (a) => accounts.save([a]),
    deleteAccount: async (accountId) => {
      db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId);
      db.prepare('DELETE FROM message_refs WHERE substr(id, 1, ?) = ?').run(
        accountId.length + 1,
        `${accountId}:`,
      );
    },
    saveMessageRefs: async (v) => refs.save(v),
    saveExtractions: async (v) => extractions.save(v),
    listExtractions: async () => extractions.list(),
    listLegs: async (options) =>
      legs.list().filter((l) => options?.includeDeleted || l.deletedAt === null),
    saveLegs: async (v) => legs.save(v),
    replaceTrips: async (v) => {
      trips.replace(v);
    },
    listTrips: async () => trips.list(),
  };
}
