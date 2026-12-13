create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  brand text,
  spec text,
  unit text,
  unit_price integer,
  price_source text,
  price_checked_on date,
  sample_status text,
  stock text,
  location text,
  note text,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz default now(),
  unique (category, name, brand)
);
alter table public.materials enable row level security;
create policy materials_read on public.materials for select to authenticated using (true);
create policy materials_admin_write on public.materials for all to authenticated using ((select is_admin())) with check ((select is_admin()));;

