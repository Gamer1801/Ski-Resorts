begin;
create table if not exists public.operations_lease (
 id integer primary key check (id=1), token uuid, expires_at timestamptz not null default '-infinity'
);
alter table public.operations_lease enable row level security;
revoke all on public.operations_lease from anon, authenticated;
insert into public.operations_lease(id) values(1) on conflict do nothing;
create or replace function public.operations_claim(p_token uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.operations_lease set token=p_token,expires_at=clock_timestamp()+interval '5 minutes'
 where id=1 and expires_at<=clock_timestamp();
 return found;
end; $$;
create or replace function public.operations_release(p_token uuid) returns void
language sql security definer set search_path='' as $$
 update public.operations_lease set token=null,expires_at='-infinity' where id=1 and token=p_token;
$$;
revoke all on function public.operations_claim(uuid), public.operations_release(uuid) from public,anon,authenticated;
grant execute on function public.operations_claim(uuid), public.operations_release(uuid) to service_role;
commit;
