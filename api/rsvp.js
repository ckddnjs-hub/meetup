// 참석 여부를 받아 저장한다. 보내기만 받고, 명단은 돌려주지 않는다.
let ready;

async function open() {
  const { sql } = await import('./_db.js');
  ready ??= sql.begin(async (t) => {
    await t`select pg_advisory_xact_lock(20270522)`; // 동시에 처음 열려도 표를 한 번만 만든다
    await t`create table if not exists public.rsvp (
      id uuid primary key,
      name text not null,
      side text not null,
      attending boolean not null,
      guests integer not null,
      meal boolean not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`;
    await t`alter table public.rsvp enable row level security`;
  }).catch((e) => { ready = undefined; throw e; });
  await ready;
  return sql;
}

function check(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: '보낸 내용을 읽지 못했습니다.' };
  if (typeof b.id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.id)) return { error: '화면을 새로 열고 다시 보내 주세요.' };
  const name = typeof b.name === 'string' ? b.name.replace(/[\p{C}\s]+/gu, ' ').trim() : '';
  if (!name || name.length > 20) return { error: '이름을 20자 안으로 적어 주세요.' };
  if (b.side !== '신랑' && b.side !== '신부') return { error: '어느 쪽 손님인지 골라 주세요.' };
  if (typeof b.attending !== 'boolean') return { error: '참석 여부를 골라 주세요.' };
  if (!b.attending) return { value: { id: b.id, name, side: b.side, attending: false, guests: 0, meal: false } };
  if (!Number.isInteger(b.guests) || b.guests < 1 || b.guests > 10) return { error: '인원은 1명에서 10명까지 고를 수 있습니다.' };
  if (typeof b.meal !== 'boolean') return { error: '식사 여부를 골라 주세요.' };
  return { value: { id: b.id, name, side: b.side, attending: true, guests: b.guests, meal: b.meal } };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: '보내기만 할 수 있습니다.' });
  }
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return res.status(415).json({ error: '보낸 내용을 읽지 못했습니다.' });
  let body;
  try { body = req.body; } catch { return res.status(400).json({ error: '보낸 내용을 읽지 못했습니다.' }); }
  const { value: v, error } = check(body);
  if (error) return res.status(400).json({ error });
  try {
    const sql = await open();
    // 같은 번호(id)로 다시 보내면 자기 답만 고친다. 장난으로 끝없이 쌓이지 않게 3000건에서 멈춘다.
    const rows = await sql`
      insert into public.rsvp (id, name, side, attending, guests, meal)
      select ${v.id}::uuid, ${v.name}::text, ${v.side}::text, ${v.attending}::boolean, ${v.guests}::integer, ${v.meal}::boolean
      where (select count(*) from public.rsvp) < 3000 or exists (select 1 from public.rsvp where id = ${v.id}::uuid)
      on conflict (id) do update set name = excluded.name, side = excluded.side, attending = excluded.attending,
        guests = excluded.guests, meal = excluded.meal, updated_at = now()
      returning 1 as ok`;
    if (!rows.length) return res.status(503).json({ error: '지금은 답을 더 받을 수 없습니다. 신랑 신부에게 직접 알려 주세요.' });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('rsvp 저장 실패:', e.code || '', e.message);
    return res.status(500).json({ error: '저장하지 못했습니다. 잠시 뒤 다시 보내 주세요.' });
  }
}
