# Quorum

[English](README.md) · [Español](README.es.md) · ![CI](https://github.com/Sebastian320CA/Quorum/actions/workflows/ci.yml/badge.svg)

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
| **Organizador** | Se registra, crea una votación con **uno o varios cargos** (cada uno con sus candidatos), define apertura y cierre y recibe los códigos. Los puede repartir (copiar, CSV, tarjetas para imprimir) o **enviar un código único por correo a cada votante**. |
| **Votante** | Entra con su código, ve la cuenta regresiva, elige un candidato (o voto en blanco) **en cada cargo**, confirma y recibe un comprobante. |
| **Público** | Con el enlace ve la cuenta regresiva en vivo, la participación y, al cierre, los resultados y un **acta oficial en PDF**. |

Además: recuperación de contraseña por correo, páginas de privacidad y términos, y ES/EN en todo (interfaz, errores de la API, correos y PDF).

## Cómo se protege el voto

- **Un código, un voto.** El código se marca como usado con una operación atómica, así que dos solicitudes simultáneas no pueden gastarlo dos veces.
- **Voto secreto.** En la base de datos solo se guarda el HMAC del código. La papeleta no guarda ni código, ni fecha, ni nada que la una con una persona.
- **Resultados sellados.** La API responde 403 a `/results` hasta que la votación cierra. Lo decide el servidor, no la interfaz.
- **Cierre automático.** El estado se calcula por fechas (programada, abierta, cerrada). No hace falta ningún proceso programado.
- **Auditoría encadenada.** Cada evento guarda el hash del anterior. Si alguien edita o borra un registro, el panel marca la cadena como alterada. Al cerrar se sella el conteo final y el acta en PDF incluye la huella final.
- **Comprobante.** Cada votante recibe un comprobante. Después del cierre puede verificar que su voto fue contado, sin revelar por quién votó.
- **Los correos no se guardan.** Al enviar códigos por correo, las direcciones solo viven en memoria durante la solicitud. Un código que no llegó a nadie se descarta para no inflar el padrón.
- **Seguridad de la cuenta.** Contraseñas con bcrypt. Los enlaces de recuperación son de un solo uso, valen 1 hora, se guardan solo como hash y al usarlos se cierran todas las sesiones abiertas. La respuesta de "olvidé mi contraseña" es la misma exista o no el correo.
- **Fuerza bruta.** Los intentos fallidos de código y de login tienen límite por IP. Los códigos tienen 12 caracteres (unos 59 bits).

Límites conocidos: si el organizador entrega dos códigos a la misma persona, el sistema no puede detectarlo. Esto es un proyecto de práctica y portafolio. Para una elección oficial hace falta una auditoría de seguridad externa.

## Idiomas

La interfaz está en español e inglés, con el selector (ES / EN) en la cabecera. La API también responde en el idioma que pide el
cliente: la web lo envía en la cabecera `X-Lang` y se usa `Accept-Language` como respaldo. Para agregar un idioma:

1. Crea un catálogo junto a `apps/web/src/i18n/es.ts` y `en.ts`, y regístralo en `i18n/index.tsx` e `i18n/lang.ts`.
2. Agrega los mensajes equivalentes en `apps/api/src/i18n.ts`, y los textos de correos y PDF en `apps/api/src/lib/mail.ts` y `report.ts`.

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

Sin `SMTP_URL`, en desarrollo, los correos (recuperar contraseña, códigos) se imprimen en la consola de la API para poder probar los enlaces.

### Pruebas

```bash
npm run typecheck
npm run smoke -w @quorum/api     # extremo a extremo: levanta la API y recorre los flujos principales
```

La prueba usa PGlite por defecto; define `DATABASE_URL` para correrla contra PostgreSQL. GitHub Actions ejecuta en cada push el typecheck,
el build, la prueba de humo contra un servicio PostgreSQL real y la construcción de la imagen Docker (`.github/workflows/ci.yml`).

## Producción

### Gratis en Vercel + Neon (portafolio)

Guía paso a paso: [DEPLOY.es.md](DEPLOY.es.md).

### Docker

```bash
cp .env.example .env   # cambia los secretos (openssl rand -hex 48) y define APP_URL
docker compose up --build
# http://localhost:3000
```

### Sin Docker

```bash
npm ci
npm run build
NODE_ENV=production DATABASE_URL=... JWT_SECRET=... CODE_PEPPER=... npm start
```

Las bases de datos de la versión con un solo cargo se migran solas al arrancar.

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `JWT_SECRET` | Firma de las sesiones del organizador (obligatoria en producción). |
| `CODE_PEPPER` | Secreto para el hash de códigos y comprobantes (obligatoria). **No lo cambies** después de emitir códigos. |
| `APP_URL` | URL pública del sitio, usada en los enlaces de los correos (obligatoria si defines `SMTP_URL`). |
| `SMTP_URL` | Conexión SMTP, p. ej. `smtps://usuario:clave@smtp.ejemplo.com:465`. Sin ella, en producción, las funciones de correo se desactivan (la interfaz las oculta). |
| `MAIL_FROM` | Remitente, p. ej. `Quorum <no-reply@ejemplo.com>`. |
| `OPERATOR_NAME`, `CONTACT_EMAIL` | Se muestran en las páginas de privacidad y términos. |
| `COOKIE_SECURE` | `true` si lo sirves por HTTPS (activa cookie `Secure` y HSTS). |
| `TRUST_PROXY` | Número de proxies de confianza (para que el límite por IP vea la IP real). |
| `PORT` | Puerto, 4000 por defecto. |

### Antes de publicarlo

- Usa HTTPS y define `COOKIE_SECURE=true`, `TRUST_PROXY=1` y `APP_URL`.
- Haz copias de seguridad de la base de datos y guarda una copia de `CODE_PEPPER` (sin él, los códigos emitidos dejan de funcionar).
- **Revisa las páginas legales.** La política de privacidad y los términos son plantillas generales que describen lo que hace el software.
  No son asesoría legal: adáptalas a tu jurisdicción y a tu organización, y completa `OPERATOR_NAME` y `CONTACT_EMAIL`.
  El texto está en `apps/web/src/i18n/es.ts` y `en.ts` (claves `privacy.*` y `terms.*`).
- El acta en PDF usa las fuentes estándar de PDF, que cubren Latin-1 (español, inglés y la mayoría de nombres de Europa occidental).
  Los caracteres fuera de ese rango se imprimen como `?`.

## Estructura

```
Quorum/
├── apps/
│   ├── api/        # Express + PostgreSQL (rutas, auditoría, códigos, correo, PDF)
│   └── web/        # React: landing, votación, papeleta y panel
├── packages/
│   └── shared/     # tipos y utilidades compartidas
└── .github/workflows/ci.yml
```

## Créditos

Estilo visual inspirado en un centro de control espacial. No se usan modelos ni texturas de la NASA. Si se agregan,
deben ir en `.glb` liviano y citarse aquí con nombre, URL y licencia.

Licencia: MIT.
