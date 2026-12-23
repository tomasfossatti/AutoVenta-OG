/**
 * Quién genera la semana (fork AutoVenta, F3). Una sola sentencia, para que el
 * cron y el botón no puedan ganar los dos. Va aparte para que
 * `tests/invariants/autoventa-contenido.test.ts` la corra contra Postgres.
 *
 * Parámetros: organización, lunes de la semana, origen ('manual' | 'cron').
 * Devuelve el número de intento, o nada si la semana ya está hecha o en curso.
 */
import { MINUTOS_DE_GENERACION } from "./reglas";

const MAX_INTENTOS_DEL_CRON = 2;

export const SQL_RECLAMAR = `insert into public.autoventa_contenido_semanas as s (organization_id, semana, origen)
 values ($1::uuid, $2::date, $3::text)
 on conflict (organization_id, semana) do update
   set estado = 'generando', intentos = s.intentos + 1, origen = excluded.origen,
       error = null, iniciada_en = now(), terminada_en = null
 where (excluded.origen = 'manual' or s.intentos < ${MAX_INTENTOS_DEL_CRON})
   and (s.estado = 'fallo'
        or (s.estado = 'generando' and s.iniciada_en < now() - interval '${MINUTOS_DE_GENERACION} minutes')
        or (s.estado = 'lista' and excluded.origen = 'manual' and not exists (
              select 1 from public.autoventa_publicaciones p
               where p.organization_id = s.organization_id and p.semana = s.semana and p.estado <> 'descartada'
                 and p.origen = 'semana')))
 returning intentos`;
