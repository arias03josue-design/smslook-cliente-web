# Visor GPS

## Inicio local

El panel usa las cuentas y los recorridos de `api-gps`. Para probar los endpoints nuevos, iniciá la copia actualizada de la API en el proyecto `api-gps`.

En PowerShell, desde `smslook-cliente-web`, configurá la URL de la API y ejecutá el visor con Node.js 20.12 o superior:

```powershell
$env:GPS_API_URL = 'http://localhost:5242'
npm.cmd start
```

Abrí [http://127.0.0.1:3000/](http://127.0.0.1:3000/) e ingresá con una cuenta `ADMINISTRADOR` u `OFICINA`. Si la base todavía no tiene administrador, inicializá una cuenta mediante `POST /users` de `api-gps`, con su clave de servicio y los campos `username`, `password` y `role: "ADMINISTRADOR"`.

También podés definir `GPS_API_URL` en un archivo `.env` junto a `package.json`. Al arrancar, el visor muestra en la terminal cuál es la URL base efectiva. Si la API está publicada bajo un prefijo, incluilo en la URL, por ejemplo `https://gps.ejemplo.com/gps/`. En un Worker, configurá `GPS_API_URL` como variable de entorno del despliegue.

El navegador consulta `/api/users` en el visor. El servidor del visor reenvía esa petición a `/panel/users` usando `GPS_API_URL`. Si la API responde 404 para `/panel/users` o `/panel/routes`, verificá que la URL base apunte al servicio correcto y que esté desplegada la versión de `api-gps` que incluye el panel.

## Despliegue con Docker en el VPS

Desde el directorio de `smslook-cliente-web` en el VPS, ejecutá:

```bash
docker compose up -d --build
```

El visor se conecta a `http://api-gps:8080` por la red Docker `apps_net`, que ya usa `api-gps`. El puerto del visor queda publicado en `127.0.0.1:3000` del VPS. Si ese puerto está ocupado, podés cambiarlo con `GPS_WEB_PORT` en `.env`.

Si vas a acceder por HTTPS mediante Nginx, definí el origen público del visor en `.env`, incluyendo cualquier puerto no estándar:

```dotenv
GPS_WEB_ORIGIN=https://visor.ejemplo.com
```

En el bloque HTTPS de ese dominio, dirigí las peticiones al visor. Si cambiaste `GPS_WEB_PORT`, usá ese mismo puerto en `proxy_pass`.

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
}
```

Con `GPS_WEB_ORIGIN`, el visor valida las operaciones contra la dirección HTTPS del navegador y marca la cookie de sesión como `Secure`.

## Permisos

| Rol | Acceso |
| --- | --- |
| Administrador | Listar usuarios, crear cuentas, cambiar contraseñas, asignar un rol y ver rutas. |
| Oficina | Listar choferes, cambiarles la contraseña y ver las rutas registradas. |
| Chofer | Sin acceso al panel web. |

El visor usa la sesión para consultar el historial. El proveedor de ajuste del mapa (OSRM) recibe las coordenadas y sus horas al abrir un recorrido.
