select month, age_band, popularity
from {{ ref('benchmark_cohorts') }}
group by month, age_band, popularity
having count(*) <> 1 or min(sample_size) < 1 or min(median_stars) < 0
