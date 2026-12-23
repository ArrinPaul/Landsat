type Row = Record<string, any>;

/** A tiny in-memory Supabase covering only the calls the auth code makes. */
export function createFakeSupabase() {
  const tables: Record<string, Row[]> = {};
  const hits = new Map<string, number>();
  const state = { down: false };

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: ((row: Row) => boolean)[] = [];
    let run: () => { data: any; error: any } = () => ({ data: match(), error: null });
    const match = () => rows.filter((row) => filters.every((f) => f(row)));
    const settle = () =>
      state.down ? { data: null, error: { message: 'database is down' } } : run();

    const query: any = {
      select: () => query,
      order: () => query,
      limit: () => query,
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return query;
      },
      lt: (column: string, value: string) => {
        filters.push((row) => row[column] < value);
        return query;
      },
      insert: (row: Row) => {
        run = () => {
          if (table === 'users' && rows.some((r) => r.email === row.email)) {
            return { data: null, error: { code: '23505', message: 'duplicate key' } };
          }
          const defaults = table === 'users' ? { disabled: false, session_version: 0 } : {};
          rows.push({ ...defaults, ...row });
          return { data: null, error: null };
        };
        return query;
      },
      update: (patch: Row) => {
        run = () => {
          match().forEach((row) => Object.assign(row, patch));
          return { data: match(), error: null };
        };
        return query;
      },
      upsert: (row: Row) => {
        run = () => {
          const existing = rows.find((r) => r.user_id === row.user_id);
          if (existing) Object.assign(existing, row);
          else rows.push({ ...row });
          return { data: rows.filter((r) => r.user_id === row.user_id), error: null };
        };
        return query;
      },
      maybeSingle: async () => {
        const { data, error } = settle();
        return { data: data?.[0] ?? null, error };
      },
      single: () => query.maybeSingle(),
      then: (resolve: any, reject: any) => Promise.resolve(settle()).then(resolve, reject),
    };
    return query;
  }

  async function rpc(_name: string, args: { p_key: string; p_max: number }) {
    if (state.down) return { data: null, error: { message: 'database is down' } };
    const count = (hits.get(args.p_key) ?? 0) + 1;
    hits.set(args.p_key, count);
    return { data: count <= args.p_max, error: null };
  }

  return { client: { from, rpc }, tables, state };
}
