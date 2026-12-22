# F7 · Edición de reels con la marca de cada agencia

## Objetivo

Que los videos que se graban en las agencias salgan editados (pausas recortadas, subtítulos, B-roll del stock, sonido) con la marca de cada una, sin abrir un editor.

## Dónde vive

Fuera de la aplicación: es una skill de Claude Code que corre en la Mac de Tomás, porque editar video necesita ffmpeg, transcripción y render, y no conviene sumar esa carga a la VPS de producción. Va en `.claude/skills/autoventa-editar-reel/` y no toca el código de la app.

## Revisar antes de construir

- El toolkit de edición que Tomás ya usa para otras marcas (Remotion, ffmpeg, Whisper, biblioteca de sonidos de Pixabay). Tomás lo pasa como carpeta.
- `lib/autoventa/ficha.ts` (F1) o una exportación de la ficha a JSON, para tomar colores, tipografías y logo.

## Qué construir

1. Skill `autoventa-editar-reel`: recibe el video crudo y el slug de la agencia, lee la ficha, transcribe, propone el plan de edición, espera el OK y renderiza.
2. Entrega en dos archivos: el MP4 vertical con solo la voz, y aparte el audio con música y efectos. Subtítulos dentro de la zona segura de Instagram Reels.
3. B-roll: fotos de las unidades del stock de esa agencia y bancos gratuitos sin atribución obligatoria (Pexels, Pixabay).
4. Opcional: subir el resultado como archivo de la publicación correspondiente del calendario (F3).

## Criterios de aceptación

- Un video de prueba de 60 segundos sale editado en menos de 30 minutos en la Mac.
- Cambiar de agencia cambia colores, tipografía y logo sin tocar la skill.
- Ningún costo nuevo: todo corre en local o con herramientas gratuitas.

## Necesita de Tomás

La carpeta del toolkit de edición y un video crudo grabado en una agencia.
