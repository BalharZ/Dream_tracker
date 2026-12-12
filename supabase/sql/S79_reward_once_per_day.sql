-- S79: a habit pays out its reward roulette at most once per day.
-- The app flips reward_claimed on the day's progress row with
--   update habit_progress set reward_claimed = true
--   where user_id = … and habit_id = … and date = … and reward_claimed = false
-- and only spins when that update hit a row. Upserts of the value don't touch
-- the column, so it stays true for the rest of the day.
alter table public.habit_progress
  add column if not exists reward_claimed boolean not null default false;
