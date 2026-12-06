{% macro cohort_median(column) -%}
  {%- if target.type == 'bigquery' -%}
    approx_quantiles({{ column }}, 2)[offset(1)]
  {%- else -%}
    median({{ column }})
  {%- endif -%}
{%- endmacro %}
