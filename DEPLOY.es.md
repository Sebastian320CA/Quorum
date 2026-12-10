# Desplegar gratis en Vercel + Neon

[English](DEPLOY.md) · [Español](DEPLOY.es.md)

Pensado para portafolio: $0, sin tarjeta y sin vencimiento.

- **Vercel (plan Hobby)** sirve la web y la API. El plan es solo para uso personal, no comercial.
- **Neon (plan Free)** es la base de datos PostgreSQL. Se suspende tras unos minutos sin uso y despierta sola en menos de un segundo, sin perder datos.

El repositorio ya trae la configuración (`vercel.json` y `api/index.js`), así que no hay que tocar código.

## 1. Neon: copia la cadena de conexión

1. En [console.neon.tech](https://console.neon.tech) abre tu proyecto y pulsa **Connect**.
2. Activa **Connection pooling** (la URL lleva `-pooler` en el host). Es la recomendada para funciones serverless.
3. Copia la cadena. Se ve así: `postgresql://usuario:clave@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require`

No hace falta correr `neon init` ni `neon deploy`. Esos comandos conectan una app en tu computadora. Quorum crea sus tablas solo la primera vez que arranca.

> La cadena contiene la contraseña de la base de datos. Pégala solo en Vercel, no la subas al repositorio ni la compartas.

## 2. Vercel: variables de entorno

En tu proyecto de Vercel ve a **Settings → Environment Variables** y agrega las tres obligatorias:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La cadena de Neon del paso 1 |
| `JWT_SECRET` | Un texto aleatorio largo |
| `CODE_PEPPER` | Otro texto aleatorio largo, distinto del anterior |

Para generar cada secreto, ejecuta esto en una terminal (una vez por secreto):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Guarda una copia de `CODE_PEPPER`.** Si cambia o se pierde, los códigos de votación ya emitidos dejan de funcionar.

Opcionales:

| Variable | Para qué |
|---|---|
| `OPERATOR_NAME`, `CONTACT_EMAIL` | Aparecen en las páginas de privacidad y términos. |
| `SMTP_URL`, `MAIL_FROM` | Activan el correo (recuperar contraseña, enviar códigos). Sin ellas la app funciona igual, pero la interfaz oculta esas opciones. |
| `APP_URL` | Solo si usas un dominio propio. Si no, se usa la URL de producción de Vercel. |

Como alternativa al paso 1 y a `DATABASE_URL`, puedes instalar la integración de Neon desde el **Marketplace** de Vercel. Crea la variable sola (Quorum acepta `DATABASE_URL` o `POSTGRES_URL`).

## 3. Configuración del proyecto en Vercel

En **Settings → Build and Deployment**:

- **Root Directory**: vacío (la raíz del repositorio).
- **Framework Preset**: *Other*. Los comandos de instalación, build y salida vienen de `vercel.json`, así que puedes dejar esos campos sin sobrescribir.

## 4. Despliega y comprueba

1. En **Deployments**, abre el último y pulsa **Redeploy**. Las variables nuevas solo se aplican en un despliegue nuevo.
2. Abre `https://TU-PROYECTO.vercel.app/api/health`. Debe responder algo como `{"ok":true,"db":"postgres",...}`.
3. Si responde un error con `server_not_configured`, el mensaje dice exactamente qué variable falta o si la conexión a la base falló.

## Qué cambia frente a un servidor normal

- **Participación en vivo.** Se actualiza cada 5 segundos en vez de al instante.
- **Primer acceso tras un rato sin uso.** La primera solicitud tarda un poco más mientras Neon y la función despiertan.
- **Límite de intentos fallidos.** Se cuenta por instancia de la función, así que es menos estricto que en un servidor único. Para un portafolio es suficiente; para una votación real usa un servidor propio (ver `docker-compose.yml`).

## Comprobarlo antes de subir (opcional)

El CI de GitHub ya lo hace en cada push. Para repetirlo en tu computadora:

```bash
npm ci
mkdir -p .vercel && echo '{"projectId":"local","orgId":"local","settings":{"framework":null}}' > .vercel/project.json
npx vercel build --yes
cp -rL .vercel/output/functions/api/index.func /tmp/func
FUNC_DIR=/tmp/func SMOKE_CMD="node scripts/vercel-harness.mjs" npm run smoke -w @quorum/api
```
