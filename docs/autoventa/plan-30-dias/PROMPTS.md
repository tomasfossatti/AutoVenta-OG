# Prompts para Claude Code

Se pegan en Claude Code abierto en la carpeta del repo, en este orden. Un prompt por sesión, con `/clear` antes de cada uno.

## Prompt 0 · Puesta a punto y revisión del plan

```
Vas a construir el plan de docs/autoventa/plan-30-dias/. Antes de escribir código:

1. Leé AUTOVENTA.md, CLAUDE.md y todos los archivos de docs/autoventa/plan-30-dias/.
2. Dejá el entorno local andando: dependencias con pnpm, Docker y `pnpm local:up`. Si falta algo que solo yo puedo hacer (instalar un programa, una clave), frená y decímelo en una lista.
3. Para cada fase (F1 a F9), revisá la sección "Revisar antes de construir" contra el código real y decime:
   - qué ya existe y se puede reutilizar,
   - qué del plan está mal o desactualizado respecto del repo,
   - qué te falta de mí para arrancar.
4. Agregá en AUTOVENTA.md una sección corta "Plan de 30 días" que apunte a docs/autoventa/plan-30-dias/README.md.

No escribas código de producto en esta sesión. Al final, dame el informe y una propuesta de ajustes al plan para que yo apruebe.
```

## Prompts de cada fase

Con el comando del repo:

```
/autoventa-fase F1
```

y así con F2, F3, hasta F9. El comando está en `.claude/commands/autoventa-fase.md` y hace siempre lo mismo: lee la fase, entra en modo plan, espera el OK, construye en una rama propia, verifica y abre el pull request.

## Prompt de cierre de semana

```
Revisá el estado del plan de docs/autoventa/plan-30-dias/: qué fases están mergeadas, cuáles tienen pull request abierto y qué quedó pendiente. Actualizá la tabla de fases del README con una columna de estado y decime qué conviene hacer la semana que viene, con el límite de uso en mente.
```

## Si algo se rompe

```
Algo dejó de funcionar después de la fase <Fx>: <qué pasa, dónde lo viste>. Encontrá la causa antes de cambiar nada, contame qué encontraste y proponé el arreglo más chico posible.
```
