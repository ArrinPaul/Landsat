-- Messages from the public contact form. Read them in the Supabase table editor.
create table if not exists contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists contact_messages_created_at_idx on contact_messages (created_at desc);
alter table contact_messages enable row level security;
