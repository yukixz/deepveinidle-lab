import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest as manage } from '../../functions/api/admin/support.js';
import { onRequest as leaderboard } from '../../functions/api/support.js';
import { onRequest as statistics } from '../../functions/api/usage-stats.js';

export function supportDatabase() {
  const db = new DatabaseSync(':memory:');
  for (const migration of ['0001_usage_sessions', '0002_usage_sessions_by_name', '0003_support'])
    db.exec(readFileSync(new URL('../../migrations/' + migration + '.sql', import.meta.url), 'utf8'));
  const env = {
    USAGE_READ_TOKEN: 'test-admin',
    USAGE_DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        const bind = (...values) => ({
          first: async () => statement.get(...values),
          all: async () => ({ results: statement.all(...values) }),
          run: async () => ({ meta: statement.run(...values) }),
        });
        return { ...bind(), bind };
      },
    },
  };
  return {
    db,
    async handle(request) {
      const path = new URL(request.url).pathname;
      const handler = {
        '/api/support': leaderboard,
        '/api/admin/support': manage,
        '/api/usage-stats': statistics,
      }[path];
      return handler({ env, request });
    },
  };
}
