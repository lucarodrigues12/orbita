-- ORBITA — schema, RLS, triggers, realtime
create table public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text, email text, active boolean not null default true,
 created_at timestamptz default now(), updated_at timestamptz default now());
create table public.user_roles(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 role text not null check (role in ('admin','editor','viewer')),
 created_at timestamptz default now(), created_by uuid);
create sequence public.schedule_code_seq;
create table public.schedules(
 id uuid primary key default gen_random_uuid(),
 name text not null,
 code text unique not null default ('CR-'||lpad(nextval('public.schedule_code_seq')::text,4,'0')),
 area text, owner_id uuid references public.profiles(id) on delete set null, owner_external_name text,
 start_date date not null, end_date date not null,
 status text not null default 'planejamento' check (status in ('planejamento','em_andamento','pausado','concluido')),
 color text default '#008CFF', description text, notes text,
 created_by uuid default auth.uid(), created_at timestamptz default now(), updated_at timestamptz default now(), archived_at timestamptz,
 check (end_date >= start_date));
create table public.activities(
 id uuid primary key default gen_random_uuid(),
 schedule_id uuid not null references public.schedules(id) on delete cascade,
 name text not null, description text, phase text,
 owner_id uuid references public.profiles(id) on delete set null, owner_external_name text,
 start_date date not null, end_date date not null,
 priority text not null default 'normal' check (priority in ('baixa','normal','alta','critica')),
 status text not null default 'nao_iniciada' check (status in ('nao_iniciada','em_andamento','concluida','bloqueada')),
 notes text, created_by uuid default auth.uid(), created_at timestamptz default now(), updated_at timestamptz default now(),
 check (end_date >= start_date));
create table public.activity_history(
 id uuid primary key default gen_random_uuid(),
 activity_id uuid, changed_by uuid, action text, old_values jsonb, new_values jsonb, created_at timestamptz default now());
create index on public.activities(schedule_id); create index on public.activities(owner_id);
create index on public.activities(end_date); create index on public.schedules(owner_id);
create index on public.activity_history(activity_id);

-- funções auxiliares (security definer evita recursão de RLS)
create or replace function public.current_role_name() returns text language sql stable security definer set search_path=public as
$$ select r.role from user_roles r join profiles p on p.id=r.user_id where r.user_id=auth.uid() and p.active $$;
create or replace function public.can_read() returns boolean language sql stable security definer set search_path=public as $$ select current_role_name() is not null $$;
create or replace function public.can_write() returns boolean language sql stable security definer set search_path=public as $$ select current_role_name() in ('admin','editor') $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select current_role_name()='admin' $$;

-- novo usuário => perfil + viewer
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into profiles(id,email,full_name) values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)));
 insert into user_roles(user_id,role) values(new.id,'viewer');
 return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end $$;
create trigger t_s before update on schedules for each row execute function touch();
create trigger t_a before update on activities for each row execute function touch();
create trigger t_p before update on profiles for each row execute function touch();

-- histórico de atividades
create or replace function public.log_activity() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb:='{}'; n jsonb:='{}'; act text;
begin
 if tg_op='INSERT' then insert into activity_history(activity_id,changed_by,action,new_values) values(new.id,auth.uid(),'criada',to_jsonb(new)); return new; end if;
 if new.end_date<>old.end_date or new.start_date<>old.start_date then o:=o||jsonb_build_object('start_date',old.start_date,'end_date',old.end_date); n:=n||jsonb_build_object('start_date',new.start_date,'end_date',new.end_date); act:='prazo alterado'; end if;
 if new.owner_id is distinct from old.owner_id or new.owner_external_name is distinct from old.owner_external_name then o:=o||jsonb_build_object('owner_id',old.owner_id); n:=n||jsonb_build_object('owner_id',new.owner_id); act:='responsável alterado'; end if;
 if new.priority<>old.priority then o:=o||jsonb_build_object('priority',old.priority); n:=n||jsonb_build_object('priority',new.priority); act:='prioridade alterada'; end if;
 if new.status<>old.status then o:=o||jsonb_build_object('status',old.status); n:=n||jsonb_build_object('status',new.status);
   act:=case when new.status='concluida' then 'concluída' when old.status='concluida' then 'reaberta' else 'status alterado' end; end if;
 if act is not null then insert into activity_history(activity_id,changed_by,action,old_values,new_values) values(new.id,auth.uid(),act,o,n); end if;
 return new; end $$;
create trigger log_a after insert or update on activities for each row execute function log_activity();

-- impedir remover/desativar/rebaixar o último admin ativo
create or replace function public.guard_last_admin_roles() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.role='admin' and (tg_op='DELETE' or new.role<>'admin') then
    if not exists (select 1 from user_roles r join profiles p on p.id=r.user_id where r.role='admin' and p.active and r.user_id<>old.user_id) then
      raise exception 'Não é possível remover o último administrador ativo';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create or replace function public.guard_last_admin_profiles() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.active and not new.active and exists (select 1 from user_roles where user_id=old.id and role='admin') then
    if not exists (select 1 from user_roles r join profiles p on p.id=r.user_id where r.role='admin' and p.active and r.user_id<>old.id) then
      raise exception 'Não é possível desativar o último administrador ativo';
    end if;
  end if;
  return new;
end $$;
create trigger g_roles before update or delete on user_roles for each row execute function guard_last_admin_roles();
create trigger g_prof before update on profiles for each row execute function guard_last_admin_profiles();

-- RLS
alter table profiles enable row level security; alter table user_roles enable row level security;
alter table schedules enable row level security; alter table activities enable row level security; alter table activity_history enable row level security;
create policy p_sel on profiles for select to authenticated using (id=auth.uid() or can_read());
create policy p_upd on profiles for update to authenticated using (is_admin()) with check (is_admin());
create policy r_sel on user_roles for select to authenticated using (user_id=auth.uid() or can_read());
create policy r_upd on user_roles for update to authenticated using (is_admin() and user_id<>auth.uid()) with check (is_admin() and user_id<>auth.uid());
create policy s_sel on schedules for select to authenticated using (can_read());
create policy s_ins on schedules for insert to authenticated with check (can_write());
create policy s_upd on schedules for update to authenticated using (can_write()) with check (can_write());
create policy s_del on schedules for delete to authenticated using (can_write());
create policy a_sel on activities for select to authenticated using (can_read());
create policy a_ins on activities for insert to authenticated with check (can_write());
create policy a_upd on activities for update to authenticated using (can_write()) with check (can_write());
create policy a_del on activities for delete to authenticated using (can_write());
create policy h_sel on activity_history for select to authenticated using (can_read());

alter publication supabase_realtime add table schedules, activities;
-- Primeiro admin: veja README (passo 4)
