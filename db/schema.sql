-- Times are clinic wall-clock times (Asia/Karachi), stored without a time zone,
-- so a server running in UTC can never shift an appointment.
create table if not exists doctors (
  id text primary key,
  name text not null,
  speciality text not null,
  days int[] not null,          -- 1 = Monday ... 7 = Sunday
  opens time not null,
  closes time not null
);
create table if not exists users (
  id text primary key,
  email text unique not null,
  password_hash text not null,
  name text not null,
  role text not null check (role in ('admin','patient','doctor')),
  doctor_id text references doctors(id)
);
create table if not exists appointments (
  id serial primary key,
  doctor_id text not null references doctors(id),
  patient_id text not null references users(id),
  start_at timestamp not null,
  status text not null default 'BOOKED' check (status in ('BOOKED','CANCELLED')),
  reason text
);
-- The final guard against double booking. Cancelled rows do not count,
-- so a freed slot can be booked again.
create unique index if not exists one_booking_per_slot
  on appointments (doctor_id, start_at) where status = 'BOOKED';

create table if not exists proposals (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references users(id),
  type text not null check (type in ('book','reschedule','cancel')),
  doctor_id text not null references doctors(id),
  appointment_id int references appointments(id),
  old_start timestamp,
  new_start timestamp,
  reason text,
  status text not null default 'PENDING' check (status in ('PENDING','CONFIRMED','CANCELLED','REPLACED','FAILED')),
  created_at timestamptz not null default now()
);
create table if not exists change_log (
  id serial primary key,
  appointment_id int not null references appointments(id),
  action text not null check (action in ('BOOKED','RESCHEDULED','CANCELLED')),
  old_start timestamp,
  new_start timestamp,
  by_user text not null references users(id),
  created_at timestamptz not null default now()
);
create table if not exists messages (
  id serial primary key,
  user_id text not null references users(id),
  role text not null check (role in ('user','assistant')),
  content text not null,
  meta jsonb,
  created_at timestamptz not null default now()
);
-- Supabase exposes public tables through its own web API. RLS with no policies
-- closes that door; our backend connects as the table owner and still works.
alter table doctors enable row level security;
alter table users enable row level security;
alter table appointments enable row level security;
alter table proposals enable row level security;
alter table change_log enable row level security;
alter table messages enable row level security;
