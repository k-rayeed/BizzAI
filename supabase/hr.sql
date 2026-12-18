
begin;

-- =====================================================
-- 1. ADD HR PERMISSIONS
-- =====================================================

insert into public.permissions (name, description)
select v.name, v.description
from (values
  ('VIEW_ATTENDANCE', 'View employee attendance'),
  ('MANAGE_ATTENDANCE', 'Manage employee attendance'),
  ('VIEW_LEAVE', 'View leave requests'),
  ('MANAGE_LEAVE', 'Approve and manage leave requests'),
  ('VIEW_PAYROLL', 'View payroll records'),
  ('MANAGE_PAYROLL', 'Manage payroll and payslips')
) as v(name, description)
where not exists (
  select 1 from public.permissions p
  where upper(p.name) = v.name
);

-- =====================================================
-- 2. ACCESS CONTROL FUNCTIONS
-- =====================================================

create or replace function public.hr_has_permission(
  p_business_id uuid,
  p_permission_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members bm
    join public.users u on u.id = bm.user_id
    join public.member_permissions mp
      on mp.business_member_id = bm.id
    join public.permissions p
      on p.id = mp.permission_id
    where bm.business_id = p_business_id
      and u.auth_user_id = auth.uid()
      and upper(p.name) = upper(p_permission_name)
  );
$$;

create or replace function public.hr_is_employee(
  p_business_id uuid,
  p_employee_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    join public.business_members bm
      on bm.id = e.business_member_id
    join public.users u
      on u.id = bm.user_id
    where e.id = p_employee_id
      and bm.business_id = p_business_id
      and u.auth_user_id = auth.uid()
  );
$$;

revoke all on function public.hr_has_permission(uuid, text)
from public;

revoke all on function public.hr_is_employee(uuid, uuid)
from public;

grant execute on function public.hr_has_permission(uuid, text)
to authenticated;

grant execute on function public.hr_is_employee(uuid, uuid)
to authenticated;

-- =====================================================
-- 3. ATTENDANCE TABLE
-- =====================================================

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),

  business_id uuid not null
    references public.businesses(id),

  employee_id uuid not null
    references public.employees(id),

  attendance_date date not null default current_date,

  check_in timestamptz,
  check_out timestamptz,

  status text not null default 'present'
    check (status in (
      'present',
      'late',
      'half_day',
      'absent'
    )),

  notes text,

  created_by uuid default auth.uid()
    references auth.users(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique(employee_id, attendance_date),

  check (check_out is null or check_in is not null),
  check (check_out is null or check_out >= check_in)
);

create index if not exists attendance_business_date_idx
on public.attendance_records (business_id, attendance_date);

-- =====================================================
-- 4. LEAVE REQUESTS TABLE
-- =====================================================

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),

  business_id uuid not null
    references public.businesses(id),

  employee_id uuid not null
    references public.employees(id),

  leave_type text not null
    check (leave_type in (
      'annual',
      'sick',
      'casual',
      'unpaid',
      'maternity',
      'paternity',
      'other'
    )),

  start_date date not null,
  end_date date not null,

  reason text not null,

  status text not null default 'pending'
    check (status in (
      'pending',
      'approved',
      'rejected',
      'cancelled'
    )),

  requested_by uuid not null default auth.uid()
    references auth.users(id),

  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,

  manager_notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  check (end_date >= start_date)
);

create index if not exists leave_business_status_idx
on public.leave_requests (business_id, status);

-- =====================================================
-- 5. PAYROLL TABLE
-- =====================================================

create table if not exists public.payroll_records (
  id uuid primary key default gen_random_uuid(),

  business_id uuid not null
    references public.businesses(id),

  employee_id uuid not null
    references public.employees(id),

  payroll_month date not null,

  currency text not null default 'BDT'
    check (currency in ('BDT', 'USD', 'EUR')),

  base_salary numeric(14,2) not null default 0
    check (base_salary >= 0),

  allowances numeric(14,2) not null default 0
    check (allowances >= 0),

  bonus numeric(14,2) not null default 0
    check (bonus >= 0),

  deductions numeric(14,2) not null default 0
    check (deductions >= 0),

  gross_salary numeric(14,2)
    generated always as (
      base_salary + allowances + bonus
    ) stored,

  net_salary numeric(14,2)
    generated always as (
      base_salary + allowances + bonus - deductions
    ) stored,

  days_present integer not null default 0
    check (days_present >= 0),

  days_absent integer not null default 0
    check (days_absent >= 0),

  status text not null default 'draft'
    check (status in (
      'draft',
      'approved',
      'paid'
    )),

  payment_date date,
  payment_method text,
  notes text,

  created_by uuid default auth.uid()
    references auth.users(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique(employee_id, payroll_month),

  check (
    payroll_month =
    date_trunc('month', payroll_month)::date
  ),

  check (
    deductions <= base_salary + allowances + bonus
  )
);

create index if not exists payroll_business_month_idx
on public.payroll_records (business_id, payroll_month);

-- =====================================================
-- 6. VALIDATE EMPLOYEE AND BUSINESS RELATIONSHIP
-- =====================================================

create or replace function public.hr_validate_employee_business()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.employees e
    join public.business_members bm
      on bm.id = e.business_member_id
    where e.id = new.employee_id
      and bm.business_id = new.business_id
  ) then
    raise exception 'Employee does not belong to this business.';
  end if;

  return new;
end;
$$;

-- Keep updated_at current.

create or replace function public.hr_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists attendance_validate_employee
on public.attendance_records;

create trigger attendance_validate_employee
before insert or update on public.attendance_records
for each row execute function public.hr_validate_employee_business();

drop trigger if exists leave_validate_employee
on public.leave_requests;

create trigger leave_validate_employee
before insert or update on public.leave_requests
for each row execute function public.hr_validate_employee_business();

drop trigger if exists payroll_validate_employee
on public.payroll_records;

create trigger payroll_validate_employee
before insert or update on public.payroll_records
for each row execute function public.hr_validate_employee_business();

drop trigger if exists attendance_updated_at
on public.attendance_records;

create trigger attendance_updated_at
before update on public.attendance_records
for each row execute function public.hr_touch_updated_at();

drop trigger if exists leave_updated_at
on public.leave_requests;

create trigger leave_updated_at
before update on public.leave_requests
for each row execute function public.hr_touch_updated_at();

drop trigger if exists payroll_updated_at
on public.payroll_records;

create trigger payroll_updated_at
before update on public.payroll_records
for each row execute function public.hr_touch_updated_at();

-- =====================================================
-- 7. ENABLE ROW LEVEL SECURITY
-- =====================================================

alter table public.attendance_records enable row level security;
alter table public.leave_requests enable row level security;
alter table public.payroll_records enable row level security;

revoke all on public.attendance_records from anon;
revoke all on public.leave_requests from anon;
revoke all on public.payroll_records from anon;

grant select, insert, update, delete
on public.attendance_records to authenticated;

grant select, insert, update, delete
on public.leave_requests to authenticated;

grant select, insert, update, delete
on public.payroll_records to authenticated;

-- =====================================================
-- 8. ATTENDANCE POLICIES
-- =====================================================

drop policy if exists attendance_read
on public.attendance_records;

create policy attendance_read
on public.attendance_records
for select to authenticated
using (
  public.hr_has_permission(business_id, 'VIEW_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
  or public.hr_is_employee(business_id, employee_id)
);

drop policy if exists attendance_insert
on public.attendance_records;

create policy attendance_insert
on public.attendance_records
for insert to authenticated
with check (
  public.hr_has_permission(business_id, 'MANAGE_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists attendance_update
on public.attendance_records;

create policy attendance_update
on public.attendance_records
for update to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
)
with check (
  public.hr_has_permission(business_id, 'MANAGE_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists attendance_delete
on public.attendance_records;

create policy attendance_delete
on public.attendance_records
for delete to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_ATTENDANCE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

-- =====================================================
-- 9. LEAVE POLICIES
-- =====================================================

drop policy if exists leave_read
on public.leave_requests;

create policy leave_read
on public.leave_requests
for select to authenticated
using (
  public.hr_has_permission(business_id, 'VIEW_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
  or public.hr_is_employee(business_id, employee_id)
);

drop policy if exists leave_insert
on public.leave_requests;

create policy leave_insert
on public.leave_requests
for insert to authenticated
with check (
  (
    public.hr_is_employee(business_id, employee_id)
    and requested_by = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
  )
  or public.hr_has_permission(business_id, 'MANAGE_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists leave_update
on public.leave_requests;

create policy leave_update
on public.leave_requests
for update to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
)
with check (
  public.hr_has_permission(business_id, 'MANAGE_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists leave_delete
on public.leave_requests;

create policy leave_delete
on public.leave_requests
for delete to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_LEAVE')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

-- =====================================================
-- 10. PAYROLL POLICIES
-- =====================================================

drop policy if exists payroll_read
on public.payroll_records;

create policy payroll_read
on public.payroll_records
for select to authenticated
using (
  public.hr_has_permission(business_id, 'VIEW_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
  or public.hr_is_employee(business_id, employee_id)
);

drop policy if exists payroll_insert
on public.payroll_records;

create policy payroll_insert
on public.payroll_records
for insert to authenticated
with check (
  public.hr_has_permission(business_id, 'MANAGE_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists payroll_update
on public.payroll_records;

create policy payroll_update
on public.payroll_records
for update to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
)
with check (
  public.hr_has_permission(business_id, 'MANAGE_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

drop policy if exists payroll_delete
on public.payroll_records;

create policy payroll_delete
on public.payroll_records
for delete to authenticated
using (
  public.hr_has_permission(business_id, 'MANAGE_PAYROLL')
  or public.hr_has_permission(business_id, 'MANAGE_EMPLOYEES')
);

commit;
