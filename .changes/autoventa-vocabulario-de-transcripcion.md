---
impacto: nada_mudou
secao: alterado
titulo: Los audios se transcriben con los nombres de los autos del stock
---

Cuando un cliente manda un audio, el servicio que lo transcribe recibe las marcas y los nombres de las unidades activas del stock de la organización, así escribe "Hilux" o "Amarok" en lugar de una palabra parecida. Antes, un audio que decía "Toyota Hilux" podía volver como "Toyota E-Boost", y el agente no encontraba la unidad. Vale para los servicios que usan Whisper (Groq, OpenAI y OpenRouter) y para el modelo de conversación cuando es él quien transcribe. Se arma solo a partir del stock, sin configurar nada, y si el stock no se puede leer el audio se transcribe igual que antes.
