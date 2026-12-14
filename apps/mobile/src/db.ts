import { openDatabaseAsync, type SQLiteBindValue, type SQLiteDatabase } from 'expo-sqlite';
import type { SqlDriver, SqlParams } from '@kelid/core';

const bind = (params?: SqlParams) => (params ?? []) as SQLiteBindValue[];

/**
 * گوشی: SQLite بومی (expo-sqlite) در پوشهٔ خصوصی برنامه.
 * همهٔ کارها پشت یک صف می‌روند تا خواندنی وسط تراکنش نیمه‌کاره نیفتد.
 */
export async function openDriver(): Promise<SqlDriver> {
  const db: SQLiteDatabase = await openDatabaseAsync('kelid.db');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  let queue: Promise<unknown> = Promise.resolve();
  const run = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    all: <T>(sql: string, params?: SqlParams) => run(() => db.getAllAsync<T>(sql, bind(params))),
    transaction: (statements) =>
      run(() =>
        db.withTransactionAsync(async () => {
          for (const st of statements) await db.runAsync(st.sql, bind(st.params));
        }),
      ),
    execScript: (sql) => run(() => db.execAsync(sql)),
  };
}
