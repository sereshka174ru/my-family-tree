begin;
create type public.family_role as enum ('owner','editor','viewer');
create table public.family_trees (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 150),
 created_at timestamptz default now() not null
);
create table public.tree_members (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 user_id uuid not null references auth.users on delete cascade, role public.family_role not null,
 created_at timestamptz default now() not null, unique(tree_id,user_id)
);
create index on public.tree_members(user_id);
create unique index one_owner on public.tree_members(tree_id) where role='owner';
create table public.invitations (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 role public.family_role not null check(role <> 'owner'), token_hash bytea not null unique,
 created_at timestamptz default now() not null, expires_at timestamptz default now()+interval '7 days' not null,
 used_at timestamptz
);
create table public.change_history (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 actor uuid, action text not null, entity text not null, record_id uuid not null, changes jsonb,
 created_at timestamptz default now() not null
);
create index on public.change_history(tree_id,created_at desc);
create domain public.partial_date as text check(value is null or (
 value ~ '^~?[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$' and
 (rtrim(ltrim(value,'~')) || case length(ltrim(value,'~')) when 4 then '-01-01' when 7 then '-01' else '' end)::date is not null
));
create table public.persons (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 first_name text not null check(length(trim(first_name)) between 1 and 150), last_name text, patronymic text, maiden_name text,
 gender text check(gender in ('m','f')), birth public.partial_date, death public.partial_date,
 birthplace text, deathplace text, burial text, nationality text, education text, occupation text, military text, residence text, biography text, notes text,
 unverified boolean not null default false, photo uuid, created_at timestamptz default now() not null, unique(tree_id,id)
);
create table public.relationships (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 a uuid not null, b uuid not null, kind text not null check(kind in ('biological','adoptive','marriage','partner')),
 started public.partial_date, ended public.partial_date, former boolean not null default false, source text,
 created_at timestamptz default now() not null, check(a<>b),
 foreign key(tree_id,a) references public.persons(tree_id,id) on delete cascade,
 foreign key(tree_id,b) references public.persons(tree_id,id) on delete cascade,
 check(kind in ('marriage','partner') or (started is null and ended is null and not former))
);
create unique index parent_once on public.relationships(tree_id,a,b,kind) where kind in ('biological','adoptive');
create unique index pair_once on public.relationships(tree_id,least(a,b),greatest(a,b),kind,coalesce(started::text,'')) where kind in ('marriage','partner');
create index on public.relationships(tree_id,b);
create table public.events (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 title text not null check(trim(title)<>''), kind text not null, dated public.partial_date, description text, place text, source text,
 created_at timestamptz default now() not null, unique(tree_id,id)
);
create table public.sources (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 person_id uuid not null, title text not null check(trim(title)<>''), description text,
 created_at timestamptz default now() not null,
 foreign key(tree_id,person_id) references public.persons(tree_id,id) on delete cascade
);
create table public.media (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 title text not null check(trim(title)<>''), kind text not null, dated public.partial_date, description text, source text,
 mime text not null, uploader uuid not null default auth.uid(), created_at timestamptz default now() not null, unique(tree_id,id)
);
alter table public.persons add foreign key(tree_id,photo) references public.media(tree_id,id) on delete set null (photo);
create table public.places (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 title text not null check(trim(title)<>''), kind text not null, lat double precision not null check(lat between -90 and 90),
 lng double precision not null check(lng between -180 and 180), person_id uuid, event_id uuid,
 created_at timestamptz default now() not null, check(num_nonnulls(person_id,event_id)=1),
 foreign key(tree_id,person_id) references public.persons(tree_id,id) on delete cascade,
 foreign key(tree_id,event_id) references public.events(tree_id,id) on delete cascade
);
create table public.media_persons (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 person_id uuid not null, media_id uuid not null, created_at timestamptz default now() not null,
 unique(tree_id,media_id,person_id),
 foreign key(tree_id,person_id) references public.persons(tree_id,id) on delete cascade,
 foreign key(tree_id,media_id) references public.media(tree_id,id) on delete cascade
);
create table public.event_persons (
 id uuid primary key default gen_random_uuid(), tree_id uuid not null references public.family_trees on delete cascade,
 person_id uuid not null, event_id uuid not null, created_at timestamptz default now() not null,
 unique(tree_id,event_id,person_id),
 foreign key(tree_id,person_id) references public.persons(tree_id,id) on delete cascade,
 foreign key(tree_id,event_id) references public.events(tree_id,id) on delete cascade
);
create function public.my_role(t uuid) returns public.family_role language sql stable security definer set search_path='' as $$
 select role from public.tree_members where tree_id=t and user_id=auth.uid()
$$;
create function public.participants(t uuid) returns table(id uuid,user_id uuid,role public.family_role,display_name text)
language sql stable security definer set search_path='' as $$
 select m.id,m.user_id,m.role,left(u.raw_user_meta_data->>'name',150)
 from public.tree_members m join auth.users u on m.user_id=u.id
 where m.tree_id=t and public.my_role(t)='owner'
 order by m.created_at
$$;
create function public.create_tree(label text) returns uuid language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
 insert into public.family_trees(name) values(label) returning id into t;
 insert into public.tree_members(tree_id,user_id,role) values(t,auth.uid(),'owner');
 return t;
end $$;
create function public.invite(t uuid, access public.family_role) returns text language plpgsql security definer set search_path='' as $$
declare token text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
 if public.my_role(t) is distinct from 'owner' then raise exception 'Недостаточно прав'; end if;
 insert into public.invitations(tree_id,role,token_hash) values(t,access,sha256(convert_to(token,'UTF8')));
 return token;
end $$;
create function public.accept_invite(token text) returns uuid language plpgsql security definer set search_path='' as $$
declare entry public.invitations;
begin
 update public.invitations set used_at=now() where token_hash=sha256(convert_to(token,'UTF8'))
 and used_at is null and expires_at>now() returning * into entry;
 if not found then raise exception 'Приглашение недействительно или уже использовано'; end if;
 insert into public.tree_members(tree_id,user_id,role) values(entry.tree_id,auth.uid(),entry.role)
 on conflict(tree_id,user_id) do nothing;
 return entry.tree_id;
end $$;
create function public.check_family() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.tree_id<>old.tree_id or new.id<>old.id) then raise exception 'Нельзя переносить записи'; end if;
 if tg_table_name='persons' then
  if new.photo is not null and not exists(select from public.media where id=new.photo and tree_id=new.tree_id and mime like 'image/%') then
   raise exception 'Для профиля требуется фотография';
  end if;
 end if;
 if tg_table_name='media' then
  if tg_op='INSERT' then
   new.uploader:=auth.uid();
   if not exists(select from storage.objects where name=new.tree_id::text||'/'||new.id::text
     and bucket_id=case when new.mime like 'image/%' then 'photos' else 'archive' end) then raise exception 'Файл отсутствует'; end if;
  elsif new.uploader<>old.uploader or new.mime<>old.mime then raise exception 'Нельзя менять файл'; end if;
 end if;
 if tg_table_name='relationships' then
  perform pg_advisory_xact_lock(hashtextextended(new.tree_id::text,0));
  if new.kind in ('biological','adoptive') and exists (
   with recursive descendants(id) as (
    select new.b union select r.b from public.relationships r join descendants d on r.a=d.id
    where r.tree_id=new.tree_id and r.id<>new.id and r.kind in ('biological','adoptive')
   ) select 1 from descendants where id=new.a
  ) then raise exception 'Циклическая связь между поколениями'; end if;
 end if;
 return new;
end $$;
create function public.audit_family() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb:=coalesce(to_jsonb(new),to_jsonb(old));
begin
 insert into public.change_history(tree_id,actor,action,entity,record_id,changes)
 values(coalesce((row_data->>'tree_id')::uuid,(row_data->>'id')::uuid),auth.uid(),tg_op,tg_table_name,
 (row_data->>'id')::uuid,jsonb_build_object('before',to_jsonb(old)-'token_hash','after',to_jsonb(new)-'token_hash'));
 return null;
end $$;
do $$
declare tab text;
begin
 foreach tab in array array['family_trees','tree_members','invitations','change_history','persons','relationships','events','sources','places','media','media_persons','event_persons'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from anon,authenticated',tab);
  execute format('grant select on public.%I to authenticated',tab);
  if tab<>'family_trees' then execute format('create index on public.%I(tree_id)',tab); end if;
  if tab='change_history' then continue; end if;
  execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.audit_family()',tab);
  if tab='family_trees' then continue; end if;
  execute format('create trigger guard before insert or update on public.%I for each row execute function public.check_family()',tab);
  if tab='invitations' then continue; end if;
  execute format('create policy read_tree on public.%I for select to authenticated using (public.my_role(tree_id) is not null)',tab);
  if tab='tree_members' then continue; end if;
  execute format('grant insert,update,delete on public.%I to authenticated',tab);
  execute format('create policy add_row on public.%I for insert to authenticated with check(public.my_role(tree_id) in (''owner'',''editor''))',tab);
  execute format('create policy edit_row on public.%I for update to authenticated using(public.my_role(tree_id) in (''owner'',''editor''))',tab);
  execute format('create policy remove_row on public.%I for delete to authenticated using(public.my_role(tree_id) %s)',tab,
   case when tab in ('persons','media') then '= ''owner''' else 'in (''owner'',''editor'')' end);
 end loop;
end $$;
create policy read_tree on public.family_trees for select to authenticated using(public.my_role(id) is not null);
grant update(name) on public.family_trees to authenticated;
create policy rename_tree on public.family_trees for update to authenticated using(public.my_role(id)='owner');
grant update(role),delete on public.tree_members to authenticated;
create policy role_change on public.tree_members for update to authenticated using(public.my_role(tree_id)='owner' and role<>'owner') with check(public.my_role(tree_id)='owner' and role<>'owner');
create policy revoke_member on public.tree_members for delete to authenticated using(public.my_role(tree_id)='owner' and role<>'owner');
grant delete on public.invitations to authenticated;
create policy read_invites on public.invitations for select to authenticated using(public.my_role(tree_id)='owner');
create policy revoke_invite on public.invitations for delete to authenticated using(public.my_role(tree_id)='owner');
create policy history on public.change_history for select to authenticated using(public.my_role(tree_id)='owner');

-- All writes run with the caller's privileges. Replacement is atomic, including dependent rows.
create function public.save_records(t uuid, records jsonb, restore boolean default false) returns void
language plpgsql set search_path='' as $$
declare tab text; item jsonb; fields text; updates text; uid uuid; affected int;
begin
 if coalesce(public.my_role(t)::text,'') not in ('editor','owner') then raise exception 'Недостаточно прав'; end if;
 perform pg_advisory_xact_lock(hashtextextended(t::text,0));
 if restore then
  if public.my_role(t)<>'owner' then raise exception 'Недостаточно прав'; end if;
  if records->>'version' is distinct from '1' or records->>'tree_id' is distinct from t::text then raise exception 'Копия другого древа'; end if;
  foreach tab in array array['persons','relationships','events','sources','places','media','media_persons','event_persons'] loop
   if jsonb_typeof(records->tab) is distinct from 'array' then raise exception 'Неполная копия'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(records->'media') m where not exists(select 1 from public.media where tree_id=t and id=(m->>'id')::uuid)) then
   raise exception 'В архиве отсутствуют файлы из копии';
  end if;
  update public.family_trees set name=records->>'name' where id=t;
  delete from public.persons where tree_id=t;
  delete from public.events where tree_id=t;
 end if;
 foreach tab in array array['media','persons','relationships','sources','events','places','media_persons','event_persons'] loop
  if not records ? tab then continue; end if;

  for item in select * from jsonb_array_elements(records->tab) loop
   uid:=(item->>'id')::uuid;
   if uid is null then raise exception 'Отсутствует идентификатор'; end if;
   if item->>'tree_id' is not null and item->>'tree_id'<>t::text then raise exception 'Другое древо'; end if;
   if tab in ('media_persons','event_persons') and item ? 'replace' then
    if tab='media_persons' then delete from public.media_persons where tree_id=t and media_id=(item->>'replace')::uuid;
    else delete from public.event_persons where tree_id=t and event_id=(item->>'replace')::uuid; end if;
    continue;
   end if;
   item:=item-'created_at'-'uploader'||jsonb_build_object('tree_id',t);
   select string_agg(quote_ident(column_name),','),string_agg(format('%1$I=excluded.%1$I',column_name),',') filter(where column_name not in ('tree_id','id'))
   into fields,updates from information_schema.columns where table_schema='public' and table_name=tab and item ? column_name;
   if updates is null then raise exception 'Пустая запись'; end if;
   execute format('insert into public.%1$I as row_data (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I,$1)
    on conflict(id) do update set %3$s where row_data.tree_id=$2',tab,fields,updates) using item,t;
   get diagnostics affected=row_count;
   if affected<>1 then raise exception 'Конфликт идентификаторов'; end if;
  end loop;
 end loop;
end $$;
create function public.family_data(t uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('tree_id',t,'version',1,'name',f.name,
 'persons',coalesce((select jsonb_agg(p order by p.created_at) from public.persons p where p.tree_id=t),'[]'),
 'relationships',coalesce((select jsonb_agg(r) from public.relationships r where r.tree_id=t),'[]'),
 'events',coalesce((select jsonb_agg(e) from public.events e where e.tree_id=t),'[]'),
 'sources',coalesce((select jsonb_agg(s) from public.sources s where s.tree_id=t),'[]'),
 'media',coalesce((select jsonb_agg(m) from public.media m where m.tree_id=t),'[]'),
 'places',coalesce((select jsonb_agg(l) from public.places l where l.tree_id=t),'[]'),
 'event_persons',coalesce((select jsonb_agg(ep) from public.event_persons ep where ep.tree_id=t),'[]'),
 'media_persons',coalesce((select jsonb_agg(mp) from public.media_persons mp where mp.tree_id=t),'[]'))
 from public.family_trees f where id=t
$$;
revoke execute on function public.participants(uuid),public.my_role(uuid),public.create_tree(text),public.invite(uuid,public.family_role),public.accept_invite(text),public.save_records(uuid,jsonb,boolean),public.family_data(uuid) from public,anon;
grant execute on function public.participants(uuid),public.my_role(uuid),public.create_tree(text),public.invite(uuid,public.family_role),public.accept_invite(text),public.save_records(uuid,jsonb,boolean),public.family_data(uuid) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('photos','photos',false,10485760,array['image/jpeg','image/png','image/webp']),
 ('archive','archive',false,20971520,array['application/pdf','audio/mpeg','audio/ogg','audio/wav','audio/mp4','image/jpeg','image/png','image/webp']);
create policy family_file_read on storage.objects for select to authenticated using (
 bucket_id in ('photos','archive') and public.my_role(split_part(name,'/',1)::uuid) is not null
);
create policy family_file_insert on storage.objects for insert to authenticated with check (
 bucket_id in ('photos','archive') and public.my_role(split_part(name,'/',1)::uuid) in ('editor','owner')
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
);
create policy family_file_delete on storage.objects for delete to authenticated using (
 bucket_id in ('photos','archive') and (public.my_role(split_part(name,'/',1)::uuid)='owner'
 or (public.my_role(split_part(name,'/',1)::uuid)='editor' and owner_id=auth.uid()::text
 and not exists(select from public.media where tree_id=split_part(name,'/',1)::uuid and id=split_part(name,'/',2)::uuid)))
);
commit;
