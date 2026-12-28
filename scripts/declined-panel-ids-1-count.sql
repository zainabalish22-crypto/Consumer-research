-- Step 1 of 2. Changes nothing. Shows how many responses step 2 would change, per study.
--
-- Before the change decided on 28 December 2026 went live, the panel ID and the other parameters
-- of a study's link were stored when somebody opened the study, also when they then declined to
-- take part. Since then only a one-way code of the panel ID is stored before the participant
-- agrees, and it is deleted when they decline. Step 2 removes what is left from before.
--
-- Run it in the Neon console (SQL Editor), after that change is live, with the LIVE branch chosen
-- above the editor: a copy shows the same numbers. All the steps: DECISIONS.md, 2026-12-28.
select coalesce(study_id, 'all studies') as study, count(*)::int as responses,
  current_database() as database, (select count(*)::int from sessions_run) as all_responses
from sessions_run
where not test and status = 'declined'
  and (panel_id is not null or coalesce(data->'params', '{}'::jsonb) <> '{}'::jsonb)
  and not coalesce(data->'answers', '{}'::jsonb) ? 'consent_version'
  and not coalesce(data->'events', '[]'::jsonb) @> '[{"type": "consent_given"}]'
group by rollup (study_id)
order by grouping(study_id), study_id;
