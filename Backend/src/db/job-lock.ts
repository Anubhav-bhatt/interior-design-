import pg from "pg";

/*
 * Lets a scheduled job run only once at a time, whatever starts it: two hosts,
 * a slow run overlapping the next, or a person running it by hand. The lock is
 * a PostgreSQL session advisory lock on a connection of its own, so it is
 * released when the job ends, and also if the process is killed.
 *
 * It needs a direct connection: a pooler in transaction mode would hand the
 * session to somebody else.
 */

/** The two-number form keeps these apart from the migrations' single-number lock. */
const NAMESPACE = 720_311;

export const JOB_LOCKS = { cleanup: 1 } as const;

export type JobOutcome<T> = { ran: true; result: T } | { ran: false };

export async function withJobLock<T>(
  url: string,
  job: keyof typeof JOB_LOCKS,
  run: () => Promise<T>,
): Promise<JobOutcome<T>> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  // A connection lost while idle must not crash the process; the job itself will report it.
  client.on("error", () => undefined);
  await client.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1, $2) AS locked",
      [NAMESPACE, JOB_LOCKS[job]],
    );
    if (rows[0]?.locked !== true) return { ran: false };
    return { ran: true, result: await run() };
  } finally {
    await client.end();
  }
}
