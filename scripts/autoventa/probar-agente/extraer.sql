-- Una línea JSON por conversación, con la forma `Conversacion` de anonimizar.ts.
-- Solo lectura. Esta salida tiene datos personales: nunca sale del servidor.
begin transaction read only;
select json_build_object(
  'canal', c.channel,
  'nombres', (
    select coalesce(json_agg(n), '[]'::json) from (
      select ct.name as n where ct.name is not null
      union select ct.display_name where ct.display_name is not null
      union select o.display_name
      union select o.legal_name
      union select u.raw_user_meta_data->>'full_name'
        from user_organizations uo join auth.users u on u.id = uo.user_id
        where uo.organization_id = o.id and u.raw_user_meta_data->>'full_name' is not null
    ) x
  ),
  'mensajes', (
    select json_agg(json_build_object('entra', m.direction = 'inbound', 'texto', coalesce(m.body, '')) order by m.created_at)
    from messages m where m.conversation_id = c.id and m.type <> 'reaction'
  )
)
from conversations c
join organizations o on o.id = c.organization_id
join contacts ct on ct.id = c.contact_id
where o.slug = :'slug'
  and not coalesce(c.is_group, false)
  and not coalesce(ct.is_personal, false)
  and exists (select 1 from messages m where m.conversation_id = c.id and m.direction = 'inbound' and coalesce(m.body, '') <> '')
order by c.created_at;
rollback;
