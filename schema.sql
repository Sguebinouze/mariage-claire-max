-- Base de l'espace témoins (Claire & Max)
create table if not exists public.temoins (email text primary key);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  wedding_date date default '2027-05-07',
  deadline date default '2027-04-02'
);
insert into public.settings (id) values (1) on conflict do nothing;

create table if not exists public.contributions (
  id uuid primary key,
  created_at timestamptz not null default now(),
  name text not null check (length(name) between 1 and 200),
  side text check (side in ('Claire','Max','Les deux')),
  relation text check (length(relation) <= 200),
  souvenir text check (length(souvenir) <= 10000),
  message text check (length(message) <= 10000),
  consent boolean not null check (consent),
  file_count int not null default 0 check (file_count between 0 and 500),
  status text not null default 'nouveau' check (status in ('nouveau','vu','retenu','écarté'))
);

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  contribution_id uuid not null references public.contributions(id) on delete cascade,
  path text not null unique,
  name text check (length(name) <= 300),
  mime text,
  size bigint,
  kind text not null check (kind in ('photo','video'))
);
create index if not exists files_contribution_idx on public.files(contribution_id);

create or replace function public.is_temoin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.temoins t where lower(t.email) = lower(auth.jwt() ->> 'email'));
$$;
revoke all on function public.is_temoin() from public;
grant execute on function public.is_temoin() to anon, authenticated;

alter table public.temoins enable row level security;
alter table public.settings enable row level security;
alter table public.contributions enable row level security;
alter table public.files enable row level security;

-- réglages : lecture par tous (dates affichées aux invités), écriture par les témoins
create policy settings_read on public.settings for select to anon, authenticated using (true);
create policy settings_write on public.settings for all to authenticated using (public.is_temoin()) with check (public.is_temoin());

-- envois : les invités peuvent seulement ajouter, jamais lire
create policy contrib_insert on public.contributions for insert to anon, authenticated with check (status = 'nouveau');
create policy contrib_read on public.contributions for select to authenticated using (public.is_temoin());
create policy contrib_update on public.contributions for update to authenticated using (public.is_temoin()) with check (public.is_temoin());
create policy contrib_delete on public.contributions for delete to authenticated using (public.is_temoin());

create policy files_insert on public.files for insert to anon, authenticated
  with check (path like contribution_id::text || '/%');
create policy files_read on public.files for select to authenticated using (public.is_temoin());
create policy files_delete on public.files for delete to authenticated using (public.is_temoin());

-- stockage : dossier privé, dépôt seul pour les invités, lecture pour les témoins
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apports', 'apports', false, 2147483648, array['image/*','video/*'])
on conflict (id) do nothing;

create policy apports_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'apports');
create policy apports_read on storage.objects for select to authenticated
  using (bucket_id = 'apports' and public.is_temoin());
create policy apports_delete on storage.objects for delete to authenticated
  using (bucket_id = 'apports' and public.is_temoin());
