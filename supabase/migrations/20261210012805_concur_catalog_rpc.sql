create or replace function public.concur_catalog(
  file_kind text,
  search_term text,
  selected_subject text,
  page_number integer
)
returns jsonb
language sql
stable
security invoker
set search_path to ''
as $function$
  with base as not materialized (
    select m.id, m.name, m.storage_path, m.mime_type, m.drive_file_id, m.catalog_path,
      coalesce(m.catalog_path[1], 'Sem matéria') as subject
    from public.materials m
    where file_kind = 'all'
      or m.mime_type = case file_kind
        when 'video' then 'video/mp4'
        when 'pdf' then 'application/pdf'
      end
  ), filtered as materialized (
    select b.*
    from base b
    where (selected_subject = '' or b.subject = selected_subject)
      and (search_term = '' or
        strpos(
          translate(lower(concat_ws(' ', b.name, array_to_string(b.catalog_path, ' '))),
            'áàâãéêíóôõúçü', 'aaaaeeioooucu'),
          translate(lower(search_term), 'áàâãéêíóôõúçü', 'aaaaeeioooucu')
        ) > 0
        or exists (
          select 1
          from public.material_chunks ch
          where ch.material_id = b.id
            and ch.search_vector @@ plainto_tsquery('portuguese', search_term)
        ))
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'subjects', coalesce((
      select jsonb_agg(to_jsonb(grouped) order by grouped.name)
      from (select subject as name, count(*) as count from base group by subject) grouped
    ), '[]'),
    'items', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.subject, p.catalog_path, p.name, p.id)
      from (
        select * from filtered
        order by subject, catalog_path, name, id
        limit 24 offset greatest(0, least(10000, page_number)) * 24
      ) p
    ), '[]')
  );
$function$;
