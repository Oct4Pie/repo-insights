with ranked as (
    select *,
        row_number() over (
            partition by event_id
            order by created_at, repo_id, repo_name nulls last, event_type nulls last,
                action nulls last, ref_type nulls last
        ) as duplicate_rank
    from {{ source('archive', 'archive_events') }}
    where event_id is not null and repo_id is not null and created_at is not null
)
select event_id, repo_id, repo_name, event_type, {{ utc_timestamp('created_at') }} as created_at, action, ref_type
from ranked
where duplicate_rank = 1
