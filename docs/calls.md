# Acceso a videollamadas

Los correos incluyen un enlace personal de invitado o anfitrión a `CALLS_BASE_URL/join/<code>`. El código es una credencial: no debe compartirse ni registrarse en logs. El calendario del profesor lleva el enlace de anfitrión; la invitación del alumno lleva el de invitado. Los enlaces existentes anteriores a esta integración no se actualizan automáticamente. Si se rota `LIVEKIT_API_SECRET`, todos los enlaces existentes dejan de funcionar.

## POST /calls/join

Endpoint público, con CORS para el origen configurado en `CALLS_BASE_URL` y límite de 20 solicitudes por IP cada 5 minutos. Enviar JSON:

```json
{ "code": "codigo-del-enlace", "name": "Ana" }
```

`code` es obligatorio; `name` es opcional, de 1 a 100 caracteres. Respuesta 200:

```json
{ "serverUrl": "wss://rtc.vanjex.dev", "token": "JWT", "roomName": "clase-UUID" }
```

Usar `serverUrl` y `token` para conectar el cliente LiveKit. La sala de asesoría se llama `asesoria-UUID`. El token dura 15 minutos para entrar; el rol anfitrión tiene permiso de administración de sala. El acceso está permitido desde `startsAt - CALL_JOIN_GRACE_MINUTES` hasta `endsAt + CALL_JOIN_GRACE_MINUTES`, inclusive (10 minutos por defecto).

Errores 403: `{ "error": { "code": "CALL_TOO_EARLY", "message": "..." } }`, `CALL_ENDED`, `CALL_CANCELLED` o `INVALID_CODE` (incluye cita inexistente). Solicitud mal formada: 400 `VALIDATION_ERROR`. Límite excedido: 429 `RATE_LIMITED`, con cabecera `Retry-After`.
