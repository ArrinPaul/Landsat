-- supabase/migrations/0007_system_settings.sql
create table system_settings (
  id int primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  maintenance_message text not null default '',
  notify_new_registrations boolean not null default true,
  notify_weekly_report boolean not null default true,
  notify_critical_errors boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into system_settings (id) values (1);
