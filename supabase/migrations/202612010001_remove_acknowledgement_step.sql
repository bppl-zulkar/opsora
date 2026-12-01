update public.tasks
set status = 'assigned', updated_at = now()
where status::text like 'ack%';

update public.task_status_history
set previous_status = 'assigned'
where previous_status::text like 'ack%';

update public.task_status_history
set new_status = 'accepted'
where new_status::text like 'ack%';

alter table public.tasks drop column if exists acknowledged_at;

create or replace function public.transition_task(
  p_task_id uuid,
  p_new_status public.task_status,
  p_remarks text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tasks;
  allowed boolean := false;
begin
  select * into t
  from public.tasks
  where id = p_task_id and organization_id = public.current_org_id()
  for update;

  if not found then raise exception 'Task not found'; end if;
  allowed := (auth.uid() in (t.created_by, t.assigned_by, t.primary_owner_id, t.approver_id));
  if not allowed then raise exception 'Not authorized'; end if;

  if (t.status, p_new_status) not in (
    ('assigned', 'in_progress'),
    ('accepted', 'in_progress'),
    ('scheduled', 'in_progress'),
    ('in_progress', 'pending_verification'),
    ('pending_verification', 'closed'),
    ('pending_verification', 'rework_required'),
    ('rework_required', 'in_progress'),
    ('in_progress', 'on_hold'),
    ('on_hold', 'in_progress'),
    ('closed', 'reopened'),
    ('reopened', 'in_progress')
  ) then
    raise exception 'Invalid lifecycle transition from % to %', t.status, p_new_status;
  end if;

  update public.tasks
  set status = p_new_status,
      updated_at = now(),
      started_at = case when p_new_status = 'in_progress' and started_at is null then now() else started_at end,
      completion_submitted_at = case when p_new_status = 'pending_verification' then now() else completion_submitted_at end,
      closed_at = case when p_new_status = 'closed' then now() else closed_at end
  where id = p_task_id;

  insert into public.task_status_history(
    organization_id, task_id, actor_id, previous_status, new_status, remarks
  ) values (
    t.organization_id, t.id, auth.uid(), t.status, p_new_status, p_remarks
  );

  insert into public.notifications(
    organization_id, user_id, task_id, event_key, title, body, dedupe_key
  )
  select t.organization_id, u, t.id, 'status_' || p_new_status,
         'Task status updated',
         t.reference || ' is now ' || replace(p_new_status::text, '_', ' '),
         'status:' || t.id || ':' || p_new_status || ':' || u
  from unnest(array[t.created_by, t.assigned_by, t.primary_owner_id]) u
  where u is not null and u <> auth.uid()
  on conflict(dedupe_key) do nothing;
end
$$;
