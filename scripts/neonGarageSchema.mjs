import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const read = file => readFile(new URL('../supabase/' + file, import.meta.url), 'utf8');

// Keep prices, transaction rules and upgrades in the same SQL as the original wallet.
function registerExternalPlayer(sql, firstWrite, playerId) {
  assert.equal(sql.split(firstWrite).length, 2, 'Expected exactly one initial write in the function');
  return sql.replace(firstWrite,
    `  insert into wallet_private.players(id) values (${playerId}) on conflict do nothing;\n${firstWrite}`);
}

export async function neonGarageSchema() {
  const schema = await read('schema.sql');
  const start = schema.indexOf('-- Per-user cumulative points totals and idempotent game point events');
  assert.ok(start >= 0, 'Wallet schema must exist');
  const wallet = registerExternalPlayer(schema.slice(start), '  insert into public.user_points_events (', 'current_user_id');
  const garage = registerExternalPlayer(await read('car-king-garage.sql'), '  insert into public.car_king_garages(user_id)', 'uid');
  const sql = [wallet, garage].join('\n')
    .replaceAll(/references auth\.users\s*\(id\)/g, 'references wallet_private.players(id)')
    .replaceAll(/\banon\b/g, 'anonymous')
    .replaceAll('auth.uid()', '(auth.user_id())::uuid');
  assert.equal((sql.match(/references wallet_private\.players/g) ?? []).length, 4);
  assert.doesNotMatch(sql, /auth\.users|auth\.uid\(/);
  return `begin;
set local lock_timeout = '5s';
create schema if not exists wallet_private;
revoke all on schema wallet_private from public, anonymous, authenticated;
create table if not exists wallet_private.players (id uuid primary key);
revoke all on wallet_private.players from public, anonymous, authenticated;
${sql}
revoke all on public.user_points_totals, public.user_points_events from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select on public.user_points_totals, public.user_points_events to authenticated;
notify pgrst, 'reload schema';
commit;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(await neonGarageSchema());
}
