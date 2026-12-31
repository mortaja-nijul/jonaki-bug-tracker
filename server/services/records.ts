import type { Db } from '../db';

/** Writes one line of history: who did what. */
export async function record(db: Db, line: { projectId?: number; bugId?: number; userId: number | null; action: string; data?: object }) {
  await db.query('INSERT INTO history (project_id, bug_id, user_id, action, data) VALUES ($1, $2, $3, $4, $5)',
    [line.projectId ?? null, line.bugId ?? null, line.userId, line.action, line.data ?? {}]);
}

/** Tells people about something. The person who did it is never told about their own work. */
export async function notify(db: Db, people: (number | null | undefined)[], doneBy: number | null, kind: string, data: object, link: string) {
  const ids = [...new Set(people.filter((id): id is number => !!id && id !== doneBy))];
  if (ids.length) await db.query('INSERT INTO notifications (user_id, kind, data, link) SELECT id, $2, $3, $4 FROM unnest($1::int[]) id', [ids, kind, data, link]);
}

/** Ids of the active members of a project who have one of these roles. */
export async function members(db: Db, projectId: number, roles: string[]): Promise<number[]> {
  return (await db.query('SELECT u.id FROM users u JOIN project_members m ON m.user_id = u.id WHERE m.project_id = $1 AND u.is_active AND u.role = ANY($2)', [projectId, roles])).rows.map((r) => r.id);
}
