# Quorum

[English](README.md) · [Español](README.es.md)

Plataforma de votaciones para cualquier organización: universidades, empresas, juntas, colectivos.
El organizador crea la votación, recibe **un código único por votante** y las urnas abren y cierran solas.
**Mientras las urnas están abiertas nadie ve quién va ganando**, ni siquiera el organizador.

- Frontend: React + TypeScript (Vite)
- Backend: Node + Express + TypeScript
- Base de datos: PostgreSQL (en desarrollo, si no hay `DATABASE_URL`, usa PGlite, un PostgreSQL embebido)
- Idiomas: español e inglés, con selector en la cabecera (se recuerda la elección; por defecto sigue al navegador)

## Qué hace

| Rol | Flujo |
|---|---|
| **Organizador** | Se registra, crea la votación (cargo, candidatos, apertura y cierre, cuántos votantes) y recibe los códigos. Los puede copiar, bajar en CSV o imprimir como tarjetas. |
| **Votante** | Entra con su código, ve la cuenta regresiva, elige una opción (o voto en blanco), confirma y recibe un comprobante. |
| **Público** | Con el enlace ve la cuenta regresiva en vivo, la participación y, al cierre, los resultados. |

## Cómo se protege el voto

- **Un código, un voto.** El código se marca como usado con una operación atómica, así que dos solicitudes simultáneas no pueden gastarlo dos veces.
- **Voto secreto.** En la base de datos solo se guarda el HMAC del código. La papeleta no guarda ni código, ni fecha, ni nada que la una con una persona.
- **Resultados sellados.** La API responde 403 a `/results` hasta que la votación cierra. Lo decide el servidor, no la interfaz.
- **Cierre automático.** El estado se calcula por fechas (programada, abierta, cerrada). No hace falta ningún proceso programado.
- **Auditoría encadenada.** Cada evento guarda el hash del anterior. Si alguien edita o borra un registro, el panel marca la cadena como alterada. Al cerrar se sella el conteo final.
- **Comprobante.** Cada votante recibe un comprobante. Después del cierre puede verificar que su voto fue contado, sin revelar por quién votó.
- **Fuerza bruta.** Los intentos fallidos de código y de login tienen límite por IP. Los códigos tienen 12 caracteres (unos 59 bits).

Límites conocidos: si el organizador entrega dos códigos a la misma persona, el sistema no puede detectarlo. Esto es un proyecto de práctica y portafolio. Para una elección oficial hace falta una auditoría de seguridad externa.

## Idiomas

La interfaz está en español e inglés, con el selector (ES / EN) en la cabecera. La API también responde en el idioma que pide el
cliente: la web lo envía en la cabecera `X-Lang` y se usa `Accept-Language` como respaldo. Para agregar un idioma:

1. Crea un catálogo junto a `apps/web/src/i18n/es.ts` y `en.ts`, y regístralo en `i18n/index.tsx` e `i18n/lang.ts`.
2. Agrega los mensajes equivalentes en `apps/api/src/i18n.ts`.

## Desarrollo

Requiere Node 20 o superior.

```bash
npm install
npm run dev        # API en :4000 y web en http://localhost:5173
```

Sin `DATABASE_URL`, los datos se guardan en `apps/api/.data/` (ignorado por git). Para usar PostgreSQL:

```bash
export DATABASE_URL=postgres://usuario:clave@localhost:5432/quorum
npm run dev
```

## Producción

### Docker

```bash
cp .env.example .env   # cambia los secretos (openssl rand -hex 48)
docker compose up --build
# http://localhost:3000
```

### Sin Docker

```bash
npm ci
npm run build
NODE_ENV=production DATABASE_URL=... JWT_SECRET=... CODE_PEPPER=... npm start
```

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `JWT_SECRET` | Firma de las sesiones del organizador (obligatoria en producción). |
| `CODE_PEPPER` | Secreto para el hash de códigos y comprobantes (obligatoria). **No lo cambies** después de emitir códigos. |
| `COOKIE_SECURE` | `true` si lo sirves por HTTPS (activa cookie `Secure` y HSTS). |
| `TRUST_PROXY` | Número de proxies de confianza (para que el límite por IP vea la IP real). |
| `PORT` | Puerto, 4000 por defecto. |

## Estructura

```
Quorum/
├── apps/
│   ├── api/        # Express + PostgreSQL (rutas, auditoría, códigos)
│   └── web/        # React: landing, votación, papeleta y panel
└── packages/
    └── shared/     # tipos y utilidades compartidas
```

## Créditos

Estilo visual inspirado en un centro de control espacial. No se usan modelos ni texturas de la NASA. Si se agregan,
deben ir en `.glb` liviano y citarse aquí con nombre, URL y licencia.

Licencia: MIT.
