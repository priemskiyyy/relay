lscpu | grep -E "Model name|^CPU\(s\)"
(
  while sleep 20; do
    echo "BUSY $(date -u +%T) load $(cut -d' ' -f1-3 /proc/loadavg)"
    ps -eo pcpu,etimes,args --sort=-pcpu | sed 1d | head -6 | cut -c1-150 | sed 's/^/BUSY   /'
    for port in $(ps -eo args | grep -oE "[p]ostgres -D .* -p [0-9]+" | grep -oE "[0-9]+$" | sort -u); do
      psql -At -F' ' "postgres://relay@127.0.0.1:$port/postgres" -c "select 'LOCK', datname, state, coalesce(wait_event_type, '-'), coalesce(wait_event, '-'), round(extract(epoch from now() - xact_start)) as age, left(regexp_replace(query, '\s+', ' ', 'g'), 90) from pg_stat_activity where xact_start < now() - interval '4 seconds' and backend_type = 'client backend' order by age desc limit 8" 2>/dev/null
    done
  done
) &
sampler=$!
for n in 1 2 3 4 5; do
  echo "== round $n $(date -u +%T)"
  node scripts/plant-bugs.mjs
done
kill $sampler
