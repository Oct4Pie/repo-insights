select month, age_band, popularity, count(*) as sample_size,
    {{ cohort_median('stars') }} as median_stars
from {{ ref('repository_months') }}
group by month, age_band, popularity
