
-- =====================================================================
-- BizzAI — Team Workspace: Task Board & Reminders, Documents & Notes
-- Run once in Supabase → SQL Editor → paste everything → Run.
-- Run it AFTER setup.sql (it needs businesses, employees,
-- business_members and users). Safe to run again.
--
-- The tables are named ws_* so they never clash with tables of the
-- same name (documents, tasks, notes...) that already exist in the
-- project from the original schema. Those tables are not touched.
--
-- Same pattern as employees/customers: the tables are locked with row
-- level security and the app only talks to the functions below.
-- Live updates use Supabase Realtime "broadcast" messages, so the
-- tables never have to be opened to the public key.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.ws_tasks (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses(id) on delete cascade,
  title            text not null check (length(trim(title)) between 1 and 200),
  description      text,
  status           text not null default 'todo'
                   check (status in ('todo', 'doing', 'done')),
  assignee_id      uuid references public.employees(id) on delete set null,
  due_at           timestamptz,
  created_by       uuid references public.employees(id) on delete set null,
  reminder_sent_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists ws_tasks_business_idx on public.ws_tasks (business_id, status);

create table if not exists public.ws_task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.ws_tasks(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_id   uuid references public.employees(id) on delete set null,
  body        text not null check (length(trim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists ws_task_comments_task_idx on public.ws_task_comments (task_id);

create table if not exists public.ws_doc_folders (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 80),
  created_at  timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.ws_documents (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  folder_id   uuid references public.ws_doc_folders(id) on delete set null,
  name        text not null check (length(trim(name)) between 1 and 200),
  file_path   text not null unique,
  mime_type   text,
  size_bytes  bigint,
  owner_id    uuid references public.employees(id) on delete set null,
  shared_with uuid[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ws_documents_business_idx on public.ws_documents (business_id);

create table if not exists public.ws_notes (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  folder_id   uuid references public.ws_doc_folders(id) on delete set null,
  title       text not null check (length(trim(title)) between 1 and 200),
  body        text not null default '',
  owner_id    uuid references public.employees(id) on delete set null,
  shared_with uuid[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ws_notes_business_idx on public.ws_notes (business_id);

alter table public.ws_tasks         enable row level security;
alter table public.ws_task_comments enable row level security;
alter table public.ws_doc_folders   enable row level security;
alter table public.ws_documents     enable row level security;
alter table public.ws_notes         enable row level security;


-- ---------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------

-- Is this employee part of this business?
create or replace function public.ws_is_employee(p_business_id uuid, p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_employee_id is not null and exists (
    select 1
    from employees e
    join business_members bm on bm.id = e.business_member_id
    where e.id = p_employee_id and bm.business_id = p_business_id
  );
$$;

-- Display name of an employee (for reminder messages).
create or replace function public.ws_employee_name(p_employee_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.full_name
  from employees e
  join business_members bm on bm.id = e.business_member_id
  join users u on u.id = bm.user_id
  where e.id = p_employee_id;
$$;

-- Keep only the employee IDs that belong to the business.
create or replace function public.ws_clean_people(p_business_id uuid, p_ids json)
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct x.id), '{}')
  from (
    select nullif(v, '')::uuid as id
    from json_array_elements_text(
      case when json_typeof(p_ids) = 'array' then p_ids else '[]'::json end
    ) v
  ) x
  where public.ws_is_employee(p_business_id, x.id);
$$;

create or replace function public.ws_check_business(p_business_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from businesses where id = p_business_id) then
    raise exception 'Business not found. Check VITE_BUSINESS_ID in your .env file.';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Task board
-- ---------------------------------------------------------------------

create or replace function public.list_tasks(p_business_id uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(json_agg(row_to_json(x) order by x."dueAt" nulls last, x."createdAt"), '[]'::json)
  from (
    select
      t.id,
      t.title,
      t.description,
      t.status,
      t.assignee_id as "assigneeId",
      t.due_at      as "dueAt",
      t.created_by  as "createdBy",
      t.created_at  as "createdAt",
      t.updated_at  as "updatedAt",
      coalesce((
        select json_agg(json_build_object(
                 'id', c.id,
                 'authorId', c.author_id,
                 'body', c.body,
                 'createdAt', c.created_at
               ) order by c.created_at)
        from ws_task_comments c
        where c.task_id = t.id
      ), '[]'::json) as comments
    from ws_tasks t
    where t.business_id = p_business_id
  ) x;
$$;

-- No "id" = add, with "id" = update.
create or replace function public.save_task(p_business_id uuid, p_task json)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid        := nullif(p_task->>'id', '')::uuid;
  v_title    text        := nullif(trim(p_task->>'title'), '');
  v_desc     text        := nullif(trim(p_task->>'description'), '');
  v_status   text        := lower(coalesce(nullif(p_task->>'status', ''), 'todo'));
  v_assignee uuid        := nullif(p_task->>'assigneeId', '')::uuid;
  v_due      timestamptz := nullif(p_task->>'dueAt', '')::timestamptz;
  v_creator  uuid        := nullif(p_task->>'createdBy', '')::uuid;
begin
  perform public.ws_check_business(p_business_id);
  if v_title is null then
    raise exception 'Task title is required.';
  end if;
  if v_status not in ('todo', 'doing', 'done') then
    raise exception 'Unknown task status: %', v_status;
  end if;
  if v_assignee is not null and not public.ws_is_employee(p_business_id, v_assignee) then
    raise exception 'The assigned employee is not part of this business.';
  end if;
  if v_creator is not null and not public.ws_is_employee(p_business_id, v_creator) then
    v_creator := null;
  end if;

  if v_id is null then
    insert into ws_tasks (business_id, title, description, status, assignee_id, due_at, created_by)
    values (p_business_id, v_title, v_desc, v_status, v_assignee, v_due, v_creator)
    returning id into v_id;
  else
    update ws_tasks
    set title = v_title,
        description = v_desc,
        status = v_status,
        -- a new deadline or a new person gets a fresh reminder
        reminder_sent_at = case
          when due_at is distinct from v_due or assignee_id is distinct from v_assignee
          then null else reminder_sent_at end,
        assignee_id = v_assignee,
        due_at = v_due,
        updated_at = now()
    where id = v_id and business_id = p_business_id;
    if not found then
      raise exception 'Task not found.';
    end if;
  end if;
  return v_id;
end;
$$;

-- Used by drag-and-drop.
create or replace function public.move_task(p_business_id uuid, p_task_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(p_status) not in ('todo', 'doing', 'done') then
    raise exception 'Unknown task status: %', p_status;
  end if;
  update ws_tasks
  set status = lower(p_status), updated_at = now()
  where id = p_task_id and business_id = p_business_id;
  if not found then
    raise exception 'Task not found.';
  end if;
end;
$$;

create or replace function public.delete_task(p_business_id uuid, p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from ws_tasks where id = p_task_id and business_id = p_business_id;
  if not found then
    raise exception 'Task not found.';
  end if;
end;
$$;

create or replace function public.add_task_comment(
  p_business_id uuid,
  p_task_id uuid,
  p_author_id uuid,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if nullif(trim(p_body), '') is null then
    raise exception 'Comment cannot be empty.';
  end if;
  if not exists (select 1 from ws_tasks where id = p_task_id and business_id = p_business_id) then
    raise exception 'Task not found.';
  end if;
  insert into ws_task_comments (task_id, business_id, author_id, body)
  values (
    p_task_id,
    p_business_id,
    case when public.ws_is_employee(p_business_id, p_author_id) then p_author_id end,
    trim(p_body)
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Reminders: one "task" notification per task, sent once it is due
-- within the next 24 hours (or already overdue) and not done yet.
-- The board calls this when it opens and every few minutes; the
-- optional pg_cron job at the bottom runs it even when nobody is online.
-- Returns how many reminders were created.
-- p_timezone (e.g. 'Asia/Dhaka') is only used to write the due time
-- in the message; the app sends the browser's time zone.
drop function if exists public.send_task_reminders(uuid);
create or replace function public.send_task_reminders(p_business_id uuid, p_timezone text default 'UTC')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  t       record;
  v_count integer := 0;
  v_who   text;
  v_tz    text := 'UTC';
  v_when  text;
begin
  if exists (select 1 from pg_timezone_names where name = p_timezone) then
    v_tz := p_timezone;
  end if;
  for t in
    select id, title, assignee_id, due_at
    from ws_tasks
    where business_id = p_business_id
      and status <> 'done'
      and assignee_id is not null
      and due_at is not null
      and due_at <= now() + interval '24 hours'
      and reminder_sent_at is null
    for update skip locked
  loop
    v_who  := coalesce(public.ws_employee_name(t.assignee_id), 'the assigned employee');
    v_when := to_char(t.due_at at time zone v_tz, 'DD Mon YYYY HH24:MI');
    begin
      insert into cc_notifications (business_id, type, message)
      values (
        p_business_id,
        'task',
        case when t.due_at < now()
          then format('Overdue: "%s" (assigned to %s) was due %s.', t.title, v_who, v_when)
          else format('Reminder: "%s" (assigned to %s) is due %s.', t.title, v_who, v_when)
        end
      );
    exception when undefined_table or undefined_column then
      raise exception 'Reminders need the cc_notifications table from the Notifications feature.';
    end;
    update ws_tasks set reminder_sent_at = now() where id = t.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Documents & notes
-- ---------------------------------------------------------------------

-- Everything the Documents page needs in one call.
create or replace function public.list_documents_and_notes(p_business_id uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'folders', coalesce((
      select json_agg(json_build_object('id', f.id, 'name', f.name) order by lower(f.name))
      from ws_doc_folders f where f.business_id = p_business_id
    ), '[]'::json),
    'documents', coalesce((
      select json_agg(json_build_object(
               'id', d.id,
               'folderId', d.folder_id,
               'name', d.name,
               'filePath', d.file_path,
               'mimeType', d.mime_type,
               'sizeBytes', d.size_bytes,
               'ownerId', d.owner_id,
               'sharedWith', to_json(d.shared_with),
               'createdAt', d.created_at,
               'updatedAt', d.updated_at
             ) order by d.created_at desc)
      from ws_documents d where d.business_id = p_business_id
    ), '[]'::json),
    'notes', coalesce((
      select json_agg(json_build_object(
               'id', n.id,
               'folderId', n.folder_id,
               'title', n.title,
               'body', n.body,
               'ownerId', n.owner_id,
               'sharedWith', to_json(n.shared_with),
               'createdAt', n.created_at,
               'updatedAt', n.updated_at
             ) order by n.updated_at desc)
      from ws_notes n where n.business_id = p_business_id
    ), '[]'::json)
  );
$$;

create or replace function public.save_doc_folder(p_business_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.ws_check_business(p_business_id);
  if nullif(trim(p_name), '') is null then
    raise exception 'Folder name is required.';
  end if;
  insert into ws_doc_folders (business_id, name)
  values (p_business_id, trim(p_name))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'A folder with that name already exists.';
end;
$$;

-- Files and notes inside go back to "Unfiled"; nothing is deleted.
create or replace function public.delete_doc_folder(p_business_id uuid, p_folder_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from ws_doc_folders where id = p_folder_id and business_id = p_business_id;
  if not found then
    raise exception 'Folder not found.';
  end if;
end;
$$;

-- No "id" = record a file that was just uploaded; with "id" = rename,
-- move to another folder, or change who it is shared with.
create or replace function public.save_document(p_business_id uuid, p_doc json)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid := nullif(p_doc->>'id', '')::uuid;
  v_name   text := nullif(trim(p_doc->>'name'), '');
  v_folder uuid := nullif(p_doc->>'folderId', '')::uuid;
  v_path   text := nullif(p_doc->>'filePath', '');
  v_owner  uuid := nullif(p_doc->>'ownerId', '')::uuid;
  v_shared uuid[] := public.ws_clean_people(p_business_id, p_doc->'sharedWith');
begin
  perform public.ws_check_business(p_business_id);
  if v_name is null then
    raise exception 'File name is required.';
  end if;
  if v_folder is not null and not exists (
    select 1 from ws_doc_folders where id = v_folder and business_id = p_business_id
  ) then
    raise exception 'Folder not found.';
  end if;

  if v_id is null then
    if v_path is null or split_part(v_path, '/', 1) <> p_business_id::text then
      raise exception 'Upload the file first.';
    end if;
    if not public.ws_is_employee(p_business_id, v_owner) then
      v_owner := null;  -- uploaded by the business owner
    end if;
    insert into ws_documents (business_id, folder_id, name, file_path, mime_type, size_bytes, owner_id, shared_with)
    values (
      p_business_id, v_folder, v_name, v_path,
      nullif(p_doc->>'mimeType', ''),
      nullif(p_doc->>'sizeBytes', '')::bigint,
      v_owner,
      array_remove(v_shared, v_owner)
    )
    returning id into v_id;
  else
    update ws_documents
    set name = v_name,
        folder_id = v_folder,
        shared_with = case when owner_id is null then v_shared else array_remove(v_shared, owner_id) end,
        updated_at = now()
    where id = v_id and business_id = p_business_id;
    if not found then
      raise exception 'Document not found.';
    end if;
  end if;
  return v_id;
end;
$$;

-- Returns the storage path so the app can remove the file itself.
create or replace function public.delete_document(p_business_id uuid, p_document_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  delete from ws_documents
  where id = p_document_id and business_id = p_business_id
  returning file_path into v_path;
  if v_path is null then
    raise exception 'Document not found.';
  end if;
  return v_path;
end;
$$;

create or replace function public.save_note(p_business_id uuid, p_note json)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid := nullif(p_note->>'id', '')::uuid;
  v_title  text := nullif(trim(p_note->>'title'), '');
  v_body   text := coalesce(p_note->>'body', '');
  v_folder uuid := nullif(p_note->>'folderId', '')::uuid;
  v_owner  uuid := nullif(p_note->>'ownerId', '')::uuid;
  v_shared uuid[] := public.ws_clean_people(p_business_id, p_note->'sharedWith');
begin
  perform public.ws_check_business(p_business_id);
  if v_title is null then
    raise exception 'Note title is required.';
  end if;
  if length(v_body) > 50000 then
    raise exception 'Note is too long (50,000 characters max).';
  end if;
  if v_folder is not null and not exists (
    select 1 from ws_doc_folders where id = v_folder and business_id = p_business_id
  ) then
    raise exception 'Folder not found.';
  end if;

  if v_id is null then
    if not public.ws_is_employee(p_business_id, v_owner) then
      v_owner := null;
    end if;
    insert into ws_notes (business_id, folder_id, title, body, owner_id, shared_with)
    values (p_business_id, v_folder, v_title, v_body, v_owner, array_remove(v_shared, v_owner))
    returning id into v_id;
  else
    update ws_notes
    set title = v_title,
        body = v_body,
        folder_id = v_folder,
        shared_with = case when owner_id is null then v_shared else array_remove(v_shared, owner_id) end,
        updated_at = now()
    where id = v_id and business_id = p_business_id;
    if not found then
      raise exception 'Note not found.';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_note(p_business_id uuid, p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from ws_notes where id = p_note_id and business_id = p_business_id;
  if not found then
    raise exception 'Note not found.';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Who can call the functions
-- ---------------------------------------------------------------------
-- The app has no login yet, so (like employees and customers) the
-- functions are callable with the public anon key. When login is added,
-- change "anon, authenticated" to "authenticated" and check the caller.

do $$
declare f text;
begin
  foreach f in array array[
    'public.list_tasks(uuid)',
    'public.save_task(uuid, json)',
    'public.move_task(uuid, uuid, text)',
    'public.delete_task(uuid, uuid)',
    'public.add_task_comment(uuid, uuid, uuid, text)',
    'public.send_task_reminders(uuid, text)',
    'public.list_documents_and_notes(uuid)',
    'public.save_doc_folder(uuid, text)',
    'public.delete_doc_folder(uuid, uuid)',
    'public.save_document(uuid, json)',
    'public.delete_document(uuid, uuid)',
    'public.save_note(uuid, json)',
    'public.delete_note(uuid, uuid)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;

  -- helpers are only used inside the functions above
  foreach f in array array[
    'public.ws_is_employee(uuid, uuid)',
    'public.ws_employee_name(uuid)',
    'public.ws_clean_people(uuid, json)',
    'public.ws_check_business(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;


-- ---------------------------------------------------------------------
-- 6. File storage (private bucket, 20 MB per file)
-- ---------------------------------------------------------------------
-- Files are stored as <business id>/<random id>-<file name>.
-- Downloads use short-lived signed links, so the bucket stays private.

insert into storage.buckets (id, name, public, file_size_limit)
values ('business-documents', 'business-documents', false, 20971520)
on conflict (id) do nothing;

create or replace function public.ws_storage_business_ok(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from businesses b where b.id::text = split_part(p_path, '/', 1)
  );
$$;
grant execute on function public.ws_storage_business_ok(text) to anon, authenticated;

drop policy if exists business_documents_read   on storage.objects;
drop policy if exists business_documents_insert on storage.objects;
drop policy if exists business_documents_delete on storage.objects;

create policy business_documents_read
on storage.objects for select to anon, authenticated
using (bucket_id = 'business-documents' and public.ws_storage_business_ok(name));

create policy business_documents_insert
on storage.objects for insert to anon, authenticated
with check (bucket_id = 'business-documents' and public.ws_storage_business_ok(name));

create policy business_documents_delete
on storage.objects for delete to anon, authenticated
using (bucket_id = 'business-documents' and public.ws_storage_business_ok(name));


-- ---------------------------------------------------------------------
-- 7. Optional: send reminders every 15 minutes even when nobody has
--    the board open. Needs the pg_cron extension
--    (Supabase → Database → Extensions → pg_cron). Uncomment to use.
-- ---------------------------------------------------------------------
-- select cron.schedule(
--   'bizzai-task-reminders',
--   '*/15 * * * *',
--   $$ select public.send_task_reminders(id, 'Asia/Dhaka') from public.businesses $$
-- );
