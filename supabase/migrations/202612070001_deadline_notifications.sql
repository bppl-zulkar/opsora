create table public.task_deadline_notifications (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks on delete cascade,
  deadline timestamptz not null,
  status text not null default 'processing' check (status in ('processing','sent','failed')),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  unique (task_id, deadline)
);

create index task_deadline_notifications_status_idx on public.task_deadline_notifications(status, created_at);
alter table public.task_deadline_notifications enable row level security;
comment on table public.task_deadline_notifications is 'Idempotency log for deadline-crossed creator and assignee emails.';
