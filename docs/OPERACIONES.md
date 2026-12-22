# Operaciones — RoBible

> Runbook: desarrollo local, build, despliegue y diagnóstico.
> Arquitectura: [ARQUITECTURA.md](ARQUITECTURA.md). Deuda conocida: [AUDITORIA-2026-09-04.md](AUDITORIA-2026-09-04.md).

## Entornos

| Entorno | Frontend | Backend |
|---|---|---|
| Local | `http://localhost:5173` (Vite) | `http://127.0.0.1:8787` (`dev-server.js` + SQLite) |
| Producción | `https://robible.com` (Workers + Static Assets, desde el 21 dic 2026) | `https://robible-api.robible.workers.dev` (Workers + D1) |

Node ≥ 24.15.0 (`.nvmrc`). El backend requiere Node ≥ 22.5 por `node:sqlite`.

## Desarrollo local

```bash
# Terminal 1 — frontend
npm install
npm run dev                 # http://localhost:5173, escucha en 0.0.0.0

# Terminal 2 — backend
cd workers/robible-api
npm install
node dev-server.js          # http://127.0.0.1:8787
```

`dev-server.js` levanta el **router de producción real** (`src/index.js`) sobre un adaptador D1 falso montado en `node:sqlite`, así que lo que se prueba en local es el mismo código que se despliega. La base de datos se crea sola en `workers/robible-api/.dev-data/robible.db` aplicando `schema.sql`; borrar ese archivo es un reset limpio.

`.env.local` en la raíz apunta el frontend al backend local:

```
VITE_API_BASE_URL=http://127.0.0.1:8787
```

Sin backend levantado la app **sigue funcionando**: los servicios caen a `localStorage` (ver el patrón API-first en [ARQUITECTURA.md](ARQUITECTURA.md#patrón-api-first-con-fallback)).

Para probar desde el móvil en la misma red, usar la IP que imprime Vite (`http://192.168.x.x:5173`). Ojo: el TTS y la PWA requieren contexto seguro; algunas features solo funcionan del todo en HTTPS o en `localhost`.

## Build

```bash
npm run build       # vite build → dist/ ; luego scripts/generate-seo.mjs
npm run preview     # sirve dist/
```

`generate-seo.mjs` escribe **dentro de `dist/`**:

- páginas HTML estáticas de libro, capítulo y versículo con texto real (para crawlers)
- páginas temáticas (`/versiculos/amor`, `/versiculos/fe`, …)
- `dist/sitemaps/{static,books,chapters,topics,verses-N}.xml` (45.000 URLs por archivo)
- `dist/sitemap.xml` como índice

Ojo con dos copias en `public/` que confunden:

- **`public/sitemap.xml`** sí lo reescribe el build (`generate-seo.mjs:524`), además de generar el de `dist/`. Por eso aparece como modificado en `git status` después de cada `npm run build`, aunque solo cambien las fechas `lastmod`. Es ruido esperado en el diff.
- **`public/sitemaps/static.xml`** es una instantánea vieja que **nadie regenera**: los sitemaps troceados solo se escriben en `dist/sitemaps/`. No la edites a mano pensando que sirve para algo.

## Despliegue del frontend (Cloudflare Workers)

**Automático al empujar a `master`**, con el job `desplegar` de [ci.yml](../.github/workflows/ci.yml), que sólo arranca si lint, tests y build han pasado. Hubo una ventana —del 21 dic 2026, la migración, hasta que se automatizó ese mismo día— en la que mergear no publicaba nada: lo automático era el build de Netlify y se perdió con él.

Se automatizó por lo que costó el despliegue manual: subió un bundle compilado con el `.env.local` de la máquina. **Un runner parte siempre de un checkout limpio y sin `.env.local`**, que es exactamente la condición que se perdió al dejar Netlify.

Antes de tocar producción, el job comprueba el **artefacto** —que el bundle no contenga un localhost y sí la URL del worker— y que las dos `[[routes]]` sigan declaradas en `wrangler.toml`; después del deploy, pide el dominio de verdad y verifica que sirve el bundle recién subido por los dos caminos (un capítulo, que sirve la capa de assets, y un versículo, que invoca el Worker).

**Secretos del repositorio** (Settings → Secrets and variables → Actions):

| Secreto | Qué es |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token de API con **Workers Scripts: Edit** (cuenta) y **Workers Routes: Edit** (zona `robible.com`). Sin el segundo, el deploy falla al sincronizar las rutas |
| `CLOUDFLARE_ACCOUNT_ID` | El id de cuenta. No está en `wrangler.toml` a propósito, para no dejar el identificador de la cuenta en el repo |

El `wranglerVersion` va **clavado** y no en `4`: esto despliega producción, y un cambio de comportamiento en la subida de assets o en la sincronización de rutas no se descubre en caliente. Al subirlo hay que comprobar antes que acepta el `compatibility_date` del `wrangler.toml` — la 4.127.0 no admite fechas posteriores al 2026-09-02.

**A mano**, si hace falta (y comprobando antes que las rutas están en el fichero del árbol desde el que se lanza):

```bash
npm run build                      # dist/ + páginas SEO + sitemaps
cd workers/robible-site
wrangler deploy
```

Configuración en [workers/robible-site/wrangler.toml](../workers/robible-site/wrangler.toml). Cuatro ajustes de ese fichero son load-bearing y están explicados en la **trampa 111** de [CLAUDE.md](../CLAUDE.md): sin `run_worker_first`, sin `not_found_handling`, `html_handling` en `auto-trailing-slash` y `workers_dev = false`. Y las dos `[[routes]]` son el interruptor del dominio: **wrangler las sincroniza con lo que diga el fichero del árbol desde el que se lanza**, así que un deploy desde una rama donde estén comentadas las retira y el dominio se queda sin servir.

Tras el deploy, comprobar que ninguna respuesta lleve `x-nf-request-id` y que `/biblia/vdc/ioan/3` siga en 200. Las peticiones a ficheros estáticos no cuentan contra el tope de 100.000 diarias; sólo las seis rutas de metadatos invocan el Worker.

**`git status` sale sucio después de cada build**: `public/sitemap.xml` lo reescribe `generate-seo.mjs`. Es ruido esperado, no lo commitees por inercia.

### La URL del backend va en el repo, no en un panel

[.env.production](../.env.production) fija `VITE_API_BASE_URL=https://robible-api.robible.workers.dev` y **no se puede borrar**.

Mientras compilaba Netlify, esa variable vivía en su panel y el `.env.local` de cada máquina —que apunta a `127.0.0.1:8787`— no estaba en su checkout. Ahora el build corre en la máquina de quien despliega, y **Vite carga `.env.local` también en el build de producción**: el primer despliegue de la migración subió un bundle que llamaba al localhost de quien lo compiló. Vite carga `.env` → `.env.local` → `.env.<modo>` → `.env.<modo>.local`, cada uno pisando al anterior, así que el fichero de modo gana pase lo que pase en la máquina.

**El síntoma no se ve en pantalla**: leer la Biblia funciona perfectamente —es fichero—, y lo que se rompe es entrar en la cuenta, sincronizar entre dispositivos y guardar predicaciones, que caen a `localStorage` sin avisar porque ése es el fallback por diseño. Se comprueba sobre el bundle desplegado, no abriendo la portada:

```bash
curl -s https://robible.com/assets/index-*.js | grep -c '127.0.0.1'   # tiene que dar 0
```

Lo vigila `tests/build-api-url.test.js`. Si `VITE_API_BASE_URL` faltara del todo, `USE_BACKEND` sería `false` y la app funcionaría en modo offline puro, también sin sincronización, avisando por consola.

### CSP y cabeceras

La política de seguridad vive en **tres** sitios que tienen que decir lo mismo (`netlify.toml`, [public/_headers](../public/_headers) y `CABECERAS_SEGURIDAD` en el Worker); los compara `tests/permissions-policy.test.js`. En Cloudflare el que manda para los ficheros es `_headers`, y para las respuestas del Worker la constante. Cualquier dominio externo nuevo (analytics, fuentes, API) hay que añadirlo a `Content-Security-Policy` en los tres o el navegador lo bloqueará. `connect-src` ya incluye `https://robible-api.robible.workers.dev`.

## Despliegue del backend (Cloudflare)

Siempre desde `workers/robible-api/`; si wrangler dice `Required Worker name missing`, es que se lanzó desde otro directorio.

```bash
cd workers/robible-api

wrangler deploy                                       # desplegar
wrangler d1 execute robible-db --file=schema.sql --remote   # aplicar/actualizar schema
wrangler secret put JWT_SECRET                        # rotar secreto (openssl rand -hex 32)
wrangler tail                                         # logs en vivo
```

Configuración en [wrangler.toml](../workers/robible-api/wrangler.toml): binding `DB` a `robible-db`, `ALLOWED_ORIGIN` (CSV de orígenes CORS) y los límites de rate. El bloque `[limits] cpu_ms` está comentado a propósito: **no está disponible en el plan Free** y rompe el deploy.

`JWT_SECRET` es un *secret*, no una var: no está en `wrangler.toml` ni en el repo. Rotarlo invalida todas las sesiones activas **y los enlaces de recuperación que estén en vuelo**, que van firmados con él.

### Correo (recuperación de contraseña)

El worker manda el enlace de «he olvidado mi contraseña» a través de **Resend** (gratis: 3.000/mes, 100/día). El envío propio de Cloudflare no sirve: en plan gratuito sólo escribe a direcciones verificadas una por una.

```bash
wrangler secret put RESEND_API_KEY     # la clave del panel de Resend
```

Alta del dominio, una sola vez: en Resend → *Domains* → añadir `robible.com` → **integración con Cloudflare**, que mete los tres registros sola (DKIM en `resend._domainkey`, SPF y MX en `send.robible.com`). El MX de la raíz —el correo de IONOS— no se toca. A mano, los registros van en «DNS only» (nube gris): proxiados, Resend no los puede leer y la verificación no pasa nunca.

`SITE_URL` (en `wrangler.toml`) es la base del enlace. Un valor equivocado manda a la gente a una dirección que no existe, y el correo es el único camino que le queda.

**Sin `RESEND_API_KEY` la función se apaga sola**: el worker contesta `mail_not_configured` y la aplicación lo dice en pantalla, en vez de prometer un correo que nadie va a enviar. En local no hace falta clave: `dev-server.js` pone `MAIL_DEBUG=1` y el correo entero —enlace incluido— sale por su terminal.

**Añadir un origen CORS** (dominio nuevo del frontend): editar `ALLOWED_ORIGIN` en `wrangler.toml` y redesplegar. La lista es explícita, no hay comodines.

## Release del service worker

**El bump ya no se hace a mano: lo hace el build** (22 dic 2026). `npm run build` termina con `node scripts/stamp-sw.mjs`, que reescribe `CACHE_NAME` en **`dist/sw.js`** —nunca en `public/sw.js`— con `robible-v<segundos de la época>`.

Por qué se automatizó: un navegador instala un service worker nuevo sólo si el fichero cambia de **bytes**, y `public/sw.js` es estático. Medido en el historial, `robible-v43` el 17 nov y `robible-v44` el 16 dic: un mes con varios despliegues y el mismo nombre de caché, así que quien tuviera la PWA instalada no recibía nada. El propietario lo vivió como «en cada despliegue tengo que purgar para ver la versión nueva».

Lo que hay que saber si se toca:

- **El número tiene que seguir siendo un número.** `activate` y el rescate de las Biblias filtran las claves por lista blanca con la forma exacta `/^robible-v\d+$/`. Un hash en el nombre queda invisible para los dos — y **no falla en ese despliegue sino en el siguiente**, cuando esa caché sea la anterior: entonces el rescate la salta y el bump cuesta 9,8 MB de descarga. `scripts/stamp-sw.mjs` lo rechaza antes de escribir nada.
- **`public/sw.js` sigue siendo la fuente de verdad** y el suelo editable a mano. Es de donde `tests/sw-cache-resiliencia.test.js` saca la versión en vez de escribirla.
- La actualización **se aplica sola al abrir** si no hay nada a medias (ni Modo Amvon ni proyección); en cualquier otro caso sale el aviso de `PwaManager` y lo acepta el usuario.

Lo vigilan `tests/sw-sellado.test.js` (incluido que el build siga llamando al sellado) y un caso de `tests/sw-cache-resiliencia.test.js` que ejecuta `install` y `activate` contra el fuente ya sellado.

## Analytics

Ambos cargados directamente en [index.html](../index.html) y contemplados en la CSP:

- Google Analytics 4 — `G-MX8YYQ3DRY`
- Microsoft Clarity — `wxqy1enrvf`

## Base de datos (D1)

```bash
cd workers/robible-api

# Producción
wrangler d1 execute robible-db --remote --command "SELECT COUNT(*) FROM users"
wrangler d1 execute robible-db --remote --command "SELECT nickname, created_at FROM users ORDER BY created_at DESC LIMIT 20"
wrangler d1 execute robible-db --remote --command "SELECT COUNT(*) FROM auth_sessions WHERE expires_at > unixepoch()*1000"

# Local (el mismo fichero que usa dev-server.js)
wrangler d1 execute robible-db --local --command "..."
```

Tablas: `users`, `auth_sessions`, `topics`, `verse_refs`, `favorites`, `notes`, `user_searches`, `highlights`, `memorizations`, `push_subscriptions`, `sermons`, `page_views`, `rate_limits`, `_meta`. Versión de schema actual: **17** (fila en `_meta`).

La 17 (17 nov 2026) no añade columnas: normaliza los emails a minúsculas y crea el índice único `idx_users_email`, porque el correo pasa a servir para iniciar sesión. **El índice falla si hay duplicados**, así que antes hay que mirarlos — y en dos formas, porque una dirección guardada como cadena **vacía** tampoco es `NULL` y dos de ellas chocarían igual:

```bash
# 1. Duplicados de verdad (excluyendo las vacías, que van en la consulta 2)
wrangler d1 execute robible-db --remote --command \
  "SELECT lower(trim(email)) AS e, COUNT(*) AS n FROM users WHERE email IS NOT NULL AND trim(email) != '' GROUP BY e HAVING n > 1"

# 2. Cadenas vacías y direcciones sin normalizar
wrangler d1 execute robible-db --remote --command \
  "SELECT COUNT(*) AS total, SUM(CASE WHEN email IS NOT NULL AND trim(email)='' THEN 1 ELSE 0 END) AS vacios, SUM(CASE WHEN email IS NOT NULL AND trim(email)!='' AND email != lower(trim(email)) THEN 1 ELSE 0 END) AS a_normalizar FROM users"
```

Si la 2 devuelve más de un `vacio`, hay que pasarlos a `NULL` antes del índice (`UPDATE users SET email = NULL WHERE trim(email) = ''`). Aplicada el 17 nov 2026 con las dos a cero.

`schema.sql` está escrito con `CREATE TABLE IF NOT EXISTS`, así que re-ejecutarlo es idempotente y seguro; **no aplica migraciones destructivas**. Un `ALTER TABLE` hay que ejecutarlo a mano y luego subir `schema_version`.

Las `FOREIGN KEY ... ON DELETE CASCADE` garantizan que borrar un usuario borra todos sus datos:

```bash
wrangler d1 execute robible-db --remote --command "DELETE FROM users WHERE nickname = 'xxx'"
```

## Diagnóstico

| Síntoma | Comprobar |
|---|---|
| La app funciona pero no sincroniza entre dispositivos | `VITE_API_BASE_URL`. Vive en `.env.production`, que **va al repo** — ya no hay panel que compile. Sin ella se cae a localStorage sin avisar |
| Errores CORS en consola | El origen debe estar en `ALLOWED_ORIGIN` de `wrangler.toml`, y redesplegado |
| `401 invalid_or_expired_token` | La sesión se valida contra la tabla `auth_sessions`, no solo por firma. Un logout o una rotación de `JWT_SECRET` la revocan |
| `429` con `Retry-After` | Rate limit: 30/min y 500/h por IP y endpoint. Ajustable en `wrangler.toml` |
| Los usuarios no ven los cambios tras un deploy | Desde el 22 dic el bump de `CACHE_NAME` lo hace el build. Comprobar que `dist/sw.js` trae un número distinto al del despliegue anterior y que el paso `stamp-sw` sigue en el `build` de `package.json`. Y que el job `desplegar` haya terminado: tarda varios minutos y antes Netlify publicaba al mergear |
| En la PWA del móvil sigue la versión de antes | El aviso de `PwaManager` estuvo tapado por el player hasta el 22 dic (z-index 20 contra 60). Hoy se aplica sola al abrir salvo con el Modo Amvon o la proyección puestos |
| Un recurso externo no carga en producción y sí en local | La CSP no lo incluye, en los tres sitios que la declaran |
| Se entra en la cuenta pero no sincroniza, y leer la Biblia va bien | El bundle salió apuntando a `127.0.0.1`. Compilar con `.env.production` presente y volver a desplegar |
| Un cambio mergeado a `master` no aparece en producción | Mirar el job `desplegar` de Actions. Si no llegó a arrancar, falló `verificar`; si falló él, el error dice cuál de las dos guardas saltó |
| El deploy falla con `Authentication error` al sincronizar rutas | Al token le falta **Workers Routes: Edit** sobre la zona. Con sólo Workers Scripts sube el código pero no puede tocar las rutas |
| Un texto sale como `app.algo.clave` | Falta esa clave en el `public/lang/*.json` de ese idioma |
| El health del API | `curl https://robible-api.robible.workers.dev/api/health` |
| `wrangler deploy` → `Authentication error [code: 10000]` | **No es un problema de permisos: el token apunta a otra cuenta.** Las credenciales de wrangler son **globales, no por proyecto**, así que un `wrangler login` hecho para otro proyecto se lleva por delante la sesión de RoBible. `wrangler whoami` tiene que decir `Dbindea@gmail.com's Account` (`335ec3b5…`); la cuenta que espera el worker está apuntada en `node_modules/.cache/wrangler/wrangler-account.json`. Para no depender de con qué cuenta estés logueado, un `CLOUDFLARE_API_TOKEN` de esa cuenta en el entorno gana sobre el OAuth |
| `curl` devuelve `000` contra cualquier HTTPS | No es la API ni la red: al curl de Git para Windows le falta el paquete de certificados (`error setting certificate verify locations`). Se ve con `curl -v`, que conecta al puerto 443 y corta ahí. Node lleva su propio almacén de CA, así que para sondear la API vale `node -e "fetch('…').then(r=>console.log(r.status))"` |
| Un cambio en `workers/` no se nota contra el servidor local | `dev-server.js` importa `src/index.js` **una sola vez, al arrancar**: Node no recarga módulos. Hay que matar el proceso del 8787 y volver a lanzarlo, o se prueba el código viejo creyendo probar el nuevo — y el falso negativo es indistinguible de un fallo real |
| El correo de recuperación no llega | Por orden: (1) `wrangler tail` — el worker registra ahí el error de Resend; (2) `daily_quota_exceeded` significa que se agotaron los 100 envíos del día, que se reinician a las 00:00 UTC; (3) dominio sin verificar en Resend, normalmente por tener los registros proxiados en Cloudflare en vez de «DNS only»; (4) si la respuesta fue `mail_not_configured`, falta `RESEND_API_KEY` |
| «Este enlace ya se ha usado» con un enlace que parece nuevo | Los enlaces llevan la huella de la contraseña que había al emitirlos, así que **cualquier cambio de contraseña invalida todos los que estuvieran en vuelo** — también los que todavía no se habían abierto. Pedir uno nuevo, en cambio, no invalida el anterior: los dos siguen valiendo hasta que se use uno |

## Verificación rápida del backend

```bash
curl http://127.0.0.1:8787/api/health

curl -X POST http://127.0.0.1:8787/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"nickname":"test","password":"secret123","securityQuestion":"favorite_number","securityAnswer":"7"}'

TOKEN="..."   # el token que devuelve register o login
curl http://127.0.0.1:8787/api/auth/me -H "Authorization: Bearer $TOKEN"
```
