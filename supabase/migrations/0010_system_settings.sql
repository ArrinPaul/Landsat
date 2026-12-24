-- Settings an admin can change while the app runs. One row only.
create table if not exists system_settings (
  id int primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  maintenance_message text not null default '',
  updated_at timestamptz not null default now()
);

insert into system_settings (id) values (1) on conflict (id) do nothing;

alter table system_settings enable row level security;
