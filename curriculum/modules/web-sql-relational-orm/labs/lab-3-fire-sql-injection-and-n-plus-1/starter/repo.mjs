export function buildSearchQuery(keyword) {
  // BUG 1: SQL Injection via template interpolation!
  return {
    sql: `SELECT id, title FROM tasks WHERE title ILIKE '%${keyword}%'`,
    params: [],
  };
}

export async function loadUsersWithTasks(db) {
  const users = await db.getAllUsers();
  // BUG 2: N+1 query inside loop!
  const out = [];
  for (const user of users) {
    const tasks = await db.getTasksByUserId(user.id);
    out.push({ ...user, tasks });
  }
  return out;
}
