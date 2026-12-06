{% macro utc_timestamp(column) -%}
    {%- if target.type == 'duckdb' -%}
      timezone('UTC', {{ column }})
    {%- elif target.type == 'snowflake' -%}
      convert_timezone('UTC', {{ column }})::timestamp_ntz
    {%- else -%}
      {{ column }}
    {%- endif -%}
{%- endmacro %}
