-- Түгжсэн мөр: 60_isolation.sql-ийн A, B өрх дээр. Түлхүүрийн хүснэгт хэрэглэгчид хаалттай.
\set ON_ERROR_STOP on
reset role;
select set_config('request.jwt.claim.sub', '', false);
update private.billing_settings set enabled = false;

do $$
declare
  hid uuid := (select household_id from public.household_members where user_id = 'a1111111-1111-4111-8111-111111111111');
  other uuid := (select household_id from public.household_members where user_id = 'b2222222-2222-4222-8222-222222222222');
  n integer;
  before_b text := (select string_agg(i::text, '|' order by id) from public.incomes i where household_id = other);
begin
  n := public.seal_rows('incomes', hid, (select jsonb_agg(jsonb_build_object('id', id, 'enc', 'v1.abc')) from public.incomes));
  assert n = (select count(*) from public.incomes where household_id = hid) and n > 0, 'seals only its own household';
  assert not exists (select 1 from public.incomes where household_id = hid and (amount is not null or source is not null or note is not null or alloc is not null)), 'plain values are gone';
  assert before_b = (select string_agg(i::text, '|' order by id) from public.incomes i where household_id = other), 'other household untouched';
  assert public.seal_rows('incomes', hid, (select jsonb_agg(jsonb_build_object('id', id, 'enc', 'v1.zzz')) from public.incomes where household_id = hid)) = 0, 'never seals twice';
  perform public.seal_rows(t, hid, '[]') from unnest(array['expenses', 'transfers', 'messages', 'audit_log', 'achievements']) t;
  begin
    perform public.seal_rows('households', hid, '[]');
    raise exception 'unknown table accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into public.household_keys (household_id, wrapped) values (hid, 'v1.key');
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', false);
insert into public.expenses (id, date, enc, amount, category, account, note, created_by)
values ('a2000000-0000-4000-8000-0000000000e1', current_date, 'v1.x', null, null, null, null, 'a1111111-1111-4111-8111-111111111111');
insert into public.messages (id, enc, created_by) values ('a2000000-0000-4000-8000-0000000000e2', 'v1.x', 'a1111111-1111-4111-8111-111111111111');
insert into public.audit_log (id, user_id, action, text, enc) values ('a2000000-0000-4000-8000-0000000000e3', 'a1111111-1111-4111-8111-111111111111', 'add', null, 'v1.x');
do $$
begin
  begin
    perform * from public.household_keys;
    raise exception 'member can read household_keys';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.seal_rows('incomes', gen_random_uuid(), '[]');
    raise exception 'member can call seal_rows';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.expenses (amount, category, account, enc, created_by) values (5, 'food', 'household', 'v1.x', auth.uid());
    raise exception 'both plain and sealed accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.expenses (amount, category, account, created_by) values (null, 'food', 'household', auth.uid());
    raise exception 'empty row accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.messages (enc, created_by) values ('plain text', auth.uid());
    raise exception 'bad seal accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;
\echo sealed rows: ok
