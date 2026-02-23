alter table public.projects
  add column if not exists is_active boolean;

update public.projects
set is_active = true
where is_active is null;

alter table public.projects
  alter column is_active set default true;

alter table public.projects
  alter column is_active set not null;
