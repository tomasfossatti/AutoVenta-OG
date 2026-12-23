/**
 * Las consultas que deciden (fork AutoVenta, F4), aparte para que
 * `tests/invariants/autoventa-piezas-y-publicacion.test.ts` las corra contra Postgres.
 */

/** Tope de borradores automáticos por agencia por día: cada uno gasta una llamada de IA. */
export const UNIDADES_POR_DIA = 10;
const MAX_INTENTOS = 3;

/**
 * Toma las unidades que quedaron disponibles por primera vez y ya tienen foto.
 * Parámetros: agencia, cuántas. La fila es la llave: dos pasadas a la vez no
 * toman la misma. Una unidad sin cambios en los últimos 3 días no es nueva: sin
 * ese corte, completar la ficha haría borradores de todo el stock.
 */
export const SQL_TOMAR_UNIDADES = `
insert into public.autoventa_piezas_de_unidad as t (product_id, organization_id)
select p.id, p.organization_id
  from public.catalog_products p
  join public.catalog_vehicle_details d on d.product_id = p.id and d.organization_id = p.organization_id
  left join public.autoventa_piezas_de_unidad t on t.product_id = p.id
 where p.organization_id = $1::uuid
   and p.ativo and d.estado = 'disponible' and cardinality(p.fotos) > 0
   and (not p.controla_estoque or p.quantidade > 0)
   and greatest(p.created_at, p.updated_at, d.updated_at) > now() - interval '3 days'
   and (t.product_id is null
        or (t.estado in ('creando', 'fallo') and t.intentos < ${MAX_INTENTOS} and t.iniciada_en < now() - interval '5 minutes'))
 order by p.created_at
 limit least($2::int, greatest(0, ${UNIDADES_POR_DIA} - (
   select count(*)::int from public.autoventa_piezas_de_unidad h
    where h.organization_id = $1::uuid and h.estado <> 'previa' and h.iniciada_en > now() - interval '1 day')))
on conflict (product_id) do update
   set estado = 'creando', intentos = t.intentos + 1, iniciada_en = now()
 where t.estado in ('creando', 'fallo') and t.intentos < ${MAX_INTENTOS} and t.iniciada_en < now() - interval '5 minutes'
returning t.product_id, t.intentos`;

/** Lo aprobado que hay que mandar ahora. Solo agencias que prendieron la publicación. */
export const SQL_POR_PROGRAMAR = `
select p.id, p.organization_id, p.formato, p.copy, p.archivos, p.pieza, p.product_id, p.prevista_para,
       p.aprobada_en::text as aprobada_en, floor(extract(epoch from p.aprobada_en) * 1000)::text as aprobacion,
       c.channel_session_id, case when p.envio_de = p.aprobada_en then p.envio_intentos else 0 end as intentos
  from public.autoventa_publicaciones p
  join public.autoventa_publicacion c on c.organization_id = p.organization_id
  join public.organizations o on o.id = p.organization_id
 where p.estado = 'aprobada' and c.publicar and c.channel_session_id is not null
   and coalesce(o.status, 'active') = 'active'
   and p.formato in ('post', 'historia') and cardinality(p.archivos) > 0
   and (p.envio_de is distinct from p.aprobada_en
        or p.envio_en < now() - make_interval(mins => 2 * p.envio_intentos))
   and (p.prevista_para > now() + interval '5 minutes'
        or (p.envio_de = p.aprobada_en and p.envio_intentos > 0))
 order by p.prevista_para
 limit $1::int`;

/** Reserva el intento. Sin fila: otra pasada lo tomó o la publicación cambió. */
export const SQL_TOMAR_ENVIO = `
update public.autoventa_publicaciones
   set envio_intentos = case when envio_de = aprobada_en then envio_intentos + 1 else 1 end,
       envio_de = aprobada_en, envio_en = now(), envio_error = null, envio_detalle = null
 where id = $1::uuid and organization_id = $2::uuid and estado = 'aprobada' and aprobada_en = $3::timestamptz
   and (envio_de is distinct from aprobada_en or envio_en < now() - make_interval(mins => 2 * envio_intentos))
returning envio_intentos`;
