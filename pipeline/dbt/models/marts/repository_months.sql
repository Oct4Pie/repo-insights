with activity as (
    select repo_id, cast({{ dbt.date_trunc('month', 'created_at') }} as date) as month,
        sum(case when event_type = 'WatchEvent' and action = 'started' then 1 else 0 end) as stars
    from {{ ref('stg_events') }}
    group by repo_id, cast({{ dbt.date_trunc('month', 'created_at') }} as date)
), creation as (
    select repo_id, min(cast(created_at as date)) as created_on
    from {{ ref('stg_events') }}
    where event_type = 'CreateEvent' and ref_type = 'repository'
    group by repo_id
), history as (
    select a.*, c.created_on,
        coalesce(sum(a.stars) over (
            partition by a.repo_id order by a.month rows between unbounded preceding and 1 preceding
        ), 0) as prior_stars
    from activity a left join creation c on c.repo_id = a.repo_id
)
select repo_id, month, stars,
    case when created_on is null then 'unknown'
         when created_on >= cast({{ dbt.dateadd('year', -1, 'month') }} as date) then 'under_1y'
         when created_on >= cast({{ dbt.dateadd('year', -3, 'month') }} as date) then '1_to_3y'
         else 'over_3y' end as age_band,
    case when prior_stars < 10 then 'under_10'
         when prior_stars < 100 then '10_to_99'
         else '100_plus' end as popularity
from history
