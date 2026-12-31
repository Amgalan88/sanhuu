-- Орлогын ерөнхий хуваарилалтын хувийг (60/20/20) өрх бүр өөрөө тохируулна.
-- [{ "from": "2027-01", "household": 50, "goal": 30, "risk": 20 }] — тухайн сараас эхлэн мөрдөнө.
-- Өнгөрсөн сарын мөр үлддэг тул хуучин тооцоо өөрчлөгдөхгүй. Хоосон = 60/20/20.
-- Одоо байгаа мөр, дүн өөрчлөгдөхгүй. Дахин ажиллуулж болно.
-- ============================================================

alter table public.households
  add column if not exists alloc_rules jsonb not null default '[]'::jsonb;

alter table public.households
  drop constraint if exists households_alloc_rules_check;

alter table public.households
  add constraint households_alloc_rules_check
  check (case when jsonb_typeof(alloc_rules) = 'array' then jsonb_array_length(alloc_rules) <= 240 else false end);

comment on column public.households.alloc_rules is
  'Орлогын хуваарилалтын хувь, сараар: [{from, household, goal, risk}], нийлбэр 100. Хоосон бол 60/20/20.';

-- 20261123120000_household_goal.sql-тэй ижил бодлого: зөвхөн өөрийн өрхийн owner, admin.
drop policy if exists households_update_goal on public.households;
create policy households_update_goal on public.households
  for update to authenticated
  using (
    id = (select private.current_household_id())
    and exists (
      select 1
      from public.household_members m
      where m.household_id = (select private.current_household_id())
        and m.user_id = (select auth.uid())
        and m.role in ('owner', 'admin')
    )
  )
  with check (id = (select private.current_household_id()));

grant update (alloc_rules) on public.households to authenticated;
