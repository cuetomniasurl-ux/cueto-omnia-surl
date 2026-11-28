# Om para PC (Windows)

Aplicación de escritorio de Om para Beatriz Aguila Cueto.

## Qué hace (v1)

| Módulo | Qué hace |
|---|---|
| **Om (chat)** | Modo local, gratis y sin internet: pegas un BL y devuelve el extracto por plecas; `whatsapp a Nombre: texto` arma el mensaje con "Buenos días/Buenas tardes"; `ayuda`. Con clave de Anthropic (opcional, en Ajustes) el chat pasa a ser Om con IA. |
| **Extractos BL** | Pegas el texto o sueltas el PDF/TXT. Un bloque por BL y un campo por línea. Los campos se pueden editar y los que faltan se marcan en naranja. Separa varios BL de un mismo documento. Verifica el dígito de control ISO 6346 de cada contenedor. |
| **Historial** | Extractos guardados en el PC, clasificados por línea de negocio, con buscador. |
| **Ajustes** | Pleca, ocultar campos vacíos, clave de IA (cifrada con Windows) y carpeta de datos. |

Qué no hace: entrar a portales, enviar WhatsApp o correo. Eso es del Om agente.

## Descargar el instalador

GitHub → pestaña **Actions** → **Om PC (Windows)** → la última ejecución en verde → **Artifacts → Om-Windows**.
Dentro vienen:
- `Om-Instalador-1.0.0.exe`: instala con acceso directo en el escritorio.
- `Om-Portable-1.0.0.exe`: se abre sin instalar.

Windows avisará con "SmartScreen protegió su PC" porque el programa no está firmado: **Más información → Ejecutar de todas formas**.

## Desarrollo

```bash
cd om-pc
npm install
npm test        # pruebas del lector de BL
npm start       # abre la app
npm run dist    # genera los .exe (en Windows)
```

Los datos se guardan en `%APPDATA%\Om\om-datos.json`.
