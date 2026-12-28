-- Step 2 of 2. PERMANENT. Run step 1 first, with the same branch chosen, and compare the numbers.
--
-- Removes the panel ID and the other link parameters from responses of people who declined to take
-- part and had not agreed before. Everything else in those responses stays. Not changed: previews,
-- simulated participants, and people who agreed first and declined a later consent step.
-- Shows how many responses were changed, per study. Running it again changes nothing.
with changed as (
  update sessions_run set panel_id = null, data = jsonb_set(data, '{params}', '{}'::jsonb)
  where not test and status = 'declined'
    and (panel_id is not null or coalesce(data->'params', '{}'::jsonb) <> '{}'::jsonb)
    and not coalesce(data->'answers', '{}'::jsonb) ? 'consent_version'
    and not coalesce(data->'events', '[]'::jsonb) @> '[{"type": "consent_given"}]'
  returning study_id
)
select coalesce(study_id, 'all studies') as study, count(*)::int as responses
from changed
group by rollup (study_id)
order by grouping(study_id), study_id;
