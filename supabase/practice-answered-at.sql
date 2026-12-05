-- record_practice_item: take the moment the answer was made (p_answered_at), so a
-- challenge answered offline in the iPhone app counts on the Japan date it was done,
-- not the date the phone came back online and sent it.
--
-- p_answered_at is optional (older app versions call with two arguments and get
-- now(), as before). A time in the future or more than 30 days old is ignored.
-- last_tried_at never moves backwards when an older offline answer arrives late.
--
-- Replaces the two-argument version from add-practice-challenges.sql (dropped first,
-- so a two-argument call isn't ambiguous between the old and new functions).

drop function if exists public.record_practice_item(uuid, boolean);

create function public.record_practice_item(p_item_id uuid, p_all_correct boolean, p_answered_at timestamptz default null)
returns public.practice_progress
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_at timestamptz := case
    when p_answered_at is null
      or p_answered_at > now() + interval '5 minutes'
      or p_answered_at < now() - interval '30 days'
    then now()
    else p_answered_at
  end;
  v_day date := (v_at at time zone 'Asia/Tokyo')::date;
  v_row public.practice_progress;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  insert into public.practice_progress (user_id, item_id, last_tried_at)
  values (auth.uid(), p_item_id, v_at)
  on conflict (user_id, item_id) do update
    set last_tried_at = greatest(coalesce(practice_progress.last_tried_at, excluded.last_tried_at), excluded.last_tried_at);

  if p_all_correct then
    update public.practice_progress
       set days_done = least(5, days_done + 1),
           last_done_on = v_day,
           mastered_at = case when days_done + 1 >= 5 and mastered_at is null then v_at else mastered_at end
     where user_id = auth.uid() and item_id = p_item_id
       and (last_done_on is null or last_done_on < v_day)
       and days_done < 5;
  end if;

  select * into v_row from public.practice_progress where user_id = auth.uid() and item_id = p_item_id;
  return v_row;
end;
$function$;

revoke all on function public.record_practice_item(uuid, boolean, timestamptz) from public;
grant execute on function public.record_practice_item(uuid, boolean, timestamptz) to anon, authenticated, service_role;
