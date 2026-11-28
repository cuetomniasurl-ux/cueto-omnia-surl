# Om para PC (Windows)

Aplicación de escritorio de Om para Beatriz Aguila Cueto.

## Qué hace (v1)

| Módulo | Qué hace |
|---|---|
| **Om (chat)** | Modo local, gratis y sin internet: pegas un BL y devuelve el extracto por plecas; `whatsapp a Nombre: texto` arma el mensaje con "Buenos días/Buenas tardes"; `ayuda`. Con clave de Anthropic (opcional, en Ajustes) el chat pasa a ser Om con IA. |
| **Extractos BL** | Pegas el texto o sueltas el PDF/TXT. Un bloque por BL y un campo por línea. Los campos se pueden editar y los que faltan se marcan en naranja. Separa varios BL de un mismo documento. Verifica el dígito de control ISO 6346 de cada contenedor. |
| **Historial** | Extractos guardados en el PC, clasificados por línea de negocio, con buscador. Exporta todo a Excel (CSV). |
| **Ajustes** | Pleca, ocultar campos vacíos, clave de IA (cifrada con Windows), copia de seguridad y recuperación. |

## Cambios pendientes de la próxima versión

- **Imagen de la app: Om** (el perro salchicha con gafas, avatar "solo Om"), recortado de la foto `IMG-20261126-WA0031_12_pi3x.jpg` de TEMP ONBAZAR / OM / 12 Om — imagen. Va en el icono del programa y del escritorio, en el logo de la barra lateral y en el de los reportes PDF.

## Novedades 2.5: reportes en PDF

- **📄 PDF en cada sección** (Extractos, Historial, Contenedores, Cuentas por pagar y Calendario). El reporte sale con lo que se ve en pantalla, filtros incluidos, y lleva logo, fecha, totales y estados en color. Se elige dónde guardarlo y se abre al terminar.

## Novedades 2.4: Actualizar entiende el JSON de seguimiento

- **⟳ Actualizar entiende también el JSON de seguimiento de Claude** (`om-paquete-1`, o un JSON con `bls`, `bookings` o `viajes`, aunque venga entre ```json```). Da de alta o completa BL y bookings sin pisar ni duplicar, y si trae estados y fechas de buques (`viajes`: estadoPortal, fechaEstado, manifiesto, etd, zarpe, etaNaviera) o de bookings (ultimoEvento, zarpe, etaNaviera…), los aplica al calendario con las mismas reglas que el parte.

## Novedades 2.3: dos instrucciones para Claude

- Ajustes → Importar desde Claude: **📋 Instrucción carga inicial (una vez)**, con todo lo ya hecho (BL con CIF, deudas pendientes y contenedores), y **📋 Instrucción seguimiento**, solo con los BL y bookings en seguimiento para el calendario. Las dos se importan con el mismo botón.

## Novedades 2.2: importar lo ya hecho y datos protegidos

- **Los datos se mantienen entre versiones.** Viven en `%APPDATA%\Om` (no en la carpeta del programa). Instalar una versión encima no los toca y desinstalar tampoco los borra.
- **Copias automáticas** en `%APPDATA%\Om\copias`: una al estrenar cada versión nueva, una diaria (se guardan las 30 últimas) y una antes de cada importación.
- **Archivo dañado:** si `om-datos.json` no se puede leer, se aparta con otro nombre y se recupera la última copia. Nunca se arranca vacío encima.


- **Ajustes → Importar lo ya hecho (paquete de Claude).**
  - **📋 Copiar instrucción para Claude** da el formato exacto (`om-paquete-1`). Claude devuelve un JSON con BL (cliente, buque, booking, CIF, expediente…), bookings, deudas (saldos iniciales y otras cuentas), pagos y contenedores con sus pasos.
  - Se elige el archivo o se pega el texto. **Revisar paquete** enseña el resumen y **Confirmar e importar** lo carga.
  - Nunca pisa lo que ya hay: los BL existentes solo rellenan lo vacío. Deudas y pagos no se duplican, así que importar el mismo paquete dos veces no cambia nada.
  - Antes de importar guarda una copia de seguridad automática en la carpeta de datos (`copias/`).
  - Rechaza la plantilla de la instrucción si se pega por error.

## Novedades 2.1: Actualizar desde el artefacto de Claude

- **⟳ Actualizar en el Calendario lee el artefacto del seguimiento de Claude.** En **Ajustes → Archivo del seguimiento** se elige una vez el archivo (por ejemplo, el de la carpeta temp de Onbazar). Om busca dentro el bloque `<pre id="parte-om" hidden>` con el parte por plecas y lo aplica. Si el archivo no ha cambiado, avisa "sin novedades". Om solo lee ese archivo, nunca lo modifica.
- El pedido para Claude ya incluye la instrucción de mantener ese bloque en el artefacto.

## Novedades 2.0: calendario de buques y Om sin APIs

- **Calendario de buques** (🚢), sin APIs de pago:
  - Salidas (🛫) y llegadas (🛬) de los buques con carga tuya: los que vienen de los BL de los sets y los de los **bookings en seguimiento** (botón **+ Booking en seguimiento**).
  - Reglas del seguimiento: amarillo = ETA del portal del Mariel (manda); rojo = ETA de la naviera con zarpe confirmado; verde = arribado según el portal. Sin zarpe ni ETA del portal, o con la ETA del portal vencida sin arribo, el buque queda fuera del calendario (en seguimiento). Sin carga tuya, no entra.
  - **📋 Pedir parte a Claude** copia el pedido (buques, bookings, reglas y formato). **📥 Pegar parte** lee el parte por plecas de Claude, lo aplica y guarda el historial de cambios. Lo que no lleva carga tuya se ignora con aviso.
  - Alerta **⚠ Bookings sin set**: el booking se enlaza solo con su BL si el BL trae el número de booking; si no, se enlaza a mano.
  - Edición a mano de cada viaje, con historial. Mes, próximos 30 días y lista de "en seguimiento, fuera del calendario".
- **Om ya no usa la API de Claude ni guarda contraseñas.** El chat es local y el seguimiento llega con el parte de Claude.
- **Contenedores → Llegada del BL automática.** Al guardar un set revisado (en historial o como expediente), Om anota la fecha y hora en cada contenedor del BL y los da de alta en el control si no estaban. Con un set corregido, la fecha y hora se corrigen y queda en el registro. No se edita a mano. Nuevo tramo **BL → Patio**, y el total se cuenta desde la llegada del BL.

## Cómo se crea una versión

La compilación ya no es automática. Cuando se pide una versión nueva, se sube el número en `package.json` y se lanza a mano el flujo **Om PC (Windows)** desde la pestaña Actions de GitHub (*Run workflow*).

## Novedades 1.9: saldos iniciales y otras cuentas por pagar

- **Cuentas por pagar → Añadir cuenta por pagar:**
  - **Saldo inicial de un BL** para lo que ya se debía. Pones el BL (aunque no esté en el historial), el cliente si quieres y el importe adeudado, o el CIF y Om calcula el %. Si el BL ya debía CIF × %, el saldo inicial lo sustituye (Om lo pregunta antes).
  - **Otra cuenta** que no es de un BL: concepto, acreedor, nº de factura, fecha e importe. Si subes la factura en PDF, Om lee el número, la fecha y el importe, y la guarda para verla luego (📄).
- Los pagos se aplican a BL, a saldos iniciales y a otras cuentas por igual: los que marques o, si no marcas ninguno, los más antiguos.
- El importe de un saldo inicial o de otra cuenta se puede corregir en la tabla. Una cuenta con pagos aplicados no se puede quitar hasta borrar esos pagos.
- La exportación a Excel trae el tipo de cada cuenta (BL, BL con saldo inicial u otra cuenta), el acreedor y la factura.

## Novedades 1.8: control de contenedores

- Nueva sección **Contenedores**. Escribes o eliges un BL y Om lo **desglosa en sus contenedores**: los toma del extracto guardado o de los que escribas, si el BL no está en el historial.
- Por contenedor, fecha y hora de **llegada a patio → liberación → extracción → devolución**. El botón ⏱ pone la hora de ahora.
- **Tiempos entre pasos** en días y horas, y el total de patio a devolución. Si falta un paso, muestra lo que **lleva** esperando (por ejemplo, "Extr.→Dev.: lleva 5 d 6 h") y se actualiza cada minuto.
- **Registro de cambios** por contenedor (🕘): qué fecha se puso o corrigió, y cuándo.
- Estado por contenedor (Sin datos, En patio, Liberado, Extraído o Devuelto), con resumen, filtros por estado y cliente, y búsqueda.
- Avisa si un paso tiene fecha anterior al previo o si falta un paso intermedio.
- La exportación a Excel trae las fechas y los tiempos de cada tramo en horas y en días.
- Las fechas siempre en formato español (dd/mm/aaaa).

## Novedades 1.7: cuentas por pagar a la importadora

- **Valor CIF por BL.** Sale de la factura del set cuando es CIF (o CIP). Si la factura es FOB o CFR, Om no inventa el CIF: lo deja vacío y avisa. Se puede poner o corregir en Extractos o en Cuentas por pagar.
- **Deuda por BL** = CIF × porcentaje. El porcentaje es 6% por defecto y se cambia en **Ajustes → Importadora**. Cada BL conserva el porcentaje con que se creó.
- **Registrar pago:** sube el comprobante en **PDF o foto** (arrastrar, elegir o Ctrl+V).
  - De un PDF, Om lee el importe, la fecha, la referencia y los BL que mencione.
  - De una foto, escribes los datos mirando la imagen.
- **El pago se asocia a los BL.** Se aplica a los BL marcados o, si no marcas ninguno, a los más antiguos, y rebaja su saldo. Admite pagos parciales. Lo que sobra queda como saldo a favor.
- **Estados por BL:** Pendiente, Parcial, Pagado o Sin CIF. Resumen por moneda: total a pagar, pagado, saldo pendiente y saldo a favor.
- **El comprobante se guarda en Om** y se copia en la carpeta del expediente de cada BL pagado. Un set corregido no lo borra.
- Si borras un pago, los BL vuelven a deber ese importe. La exportación a Excel trae, por BL, el CIF, el %, lo que hay que pagar, lo pagado, el saldo, el estado y el detalle de pagos.

## Novedades 1.6: clientes en lugar de líneas de negocio

- Se quita la clasificación por línea de negocio.
- **El cliente lo asignas tú.** Nunca se rellena solo. Un BL sin cliente queda pendiente y se lo pones cuando quieras:
  - en **Extractos**, en la casilla de cada BL;
  - en **Historial**, en la casilla de cada fila (se guarda al salir de ella).
- **Historial:** filtro por cliente con el número de BL de cada uno, filtro **"Sin cliente"** y aviso **⚠ N sin cliente** para completar los pendientes.
- **Ajustes → Clientes:** añadir, renombrar (corrige todos sus BL; si el nombre ya existe, los une) y quitar (sus BL quedan sin cliente).
- Al reabrir un BL que ya tiene cliente (por ejemplo, un set corregido), aparece con el suyo y se puede cambiar o vaciar.
- La exportación a Excel trae la columna "Cliente".

## Novedades 1.5: adjuntar en el chat

- Botón **📎** en el chat de Om. También puedes **arrastrar** los archivos a cualquier parte de la ventana o **pegarlos con Ctrl+V** después de copiarlos en el Explorador de Windows.
- Admite **varios PDF a la vez** (BL, factura, packing list…), además de RAR y ZIP.
- Om responde con el extracto y el cotejo, y con un botón para **Guardar expediente** sin salir del chat.

## Novedades 1.4: RAR y ZIP

- Suelta el set en **.rar** o **.zip** y Om lo descomprime solo, sin WinRAR ni 7-Zip.
- Lee todos los PDF y TXT de dentro como un único set: extracto del BL y cotejo del resto.
- Si dentro hay otro .rar o .zip, también lo abre. Ignora la basura de Mac (`__MACOSX`).
- Al guardar el expediente copia todos los archivos de dentro, incluidos los que no lee (Excel, imágenes…).
- Avisa si el comprimido tiene contraseña, está dañado o es un RAR dividido en partes (.part1, .part2…), que no se admite.
- Protecciones: los nombres maliciosos (`..\..\`) no salen de la carpeta temporal, y el límite es 1 GB descomprimido.

## Novedades 1.3: expedientes

- **Ajustes → Expedientes → Elegir carpeta.** Es la carpeta donde se crean los expedientes.
- **Extractos → Guardar expediente.** Crea `NNN - BL … - FAC … - producto - buque viaje` con el número siguiente a las carpetas que ya empiezan por número. Respeta las cifras que ya uses (001, 0001…) e ignora las carpetas sin número. Dentro guarda el PDF original del set y `Extracto BL ….txt` con el extracto y el cotejo.
- La factura y el producto salen del set y se pueden corregir antes de guardar. El nombre de la carpeta se ve en vivo.
- **Set corregido.** Si el BL ya tiene expediente, Om lo encuentra y pregunta. Al aceptar, sustituye en esa carpeta: los archivos que puso Om antes van a la **Papelera de Windows**, se guardan los nuevos, la carpeta conserva su número y se renombra si cambiaron la factura, el producto o el buque. Los documentos que añadiste tú a mano no se tocan.
- En Historial, el botón **Exp. NNN** abre la carpeta del expediente.

## Novedades 1.2

- **Set documental completo.** Pega o suelta el PDF con BL + factura comercial + packing list + certificados (origen, seguro, fitosanitario, sanitario, calidad), aviso de llegada o telex release. Om reconoce cada documento, incluido un BL de varias páginas.
- **El BL manda.** El extracto sale solo del BL. El resto se coteja contra él: contenedores, peso bruto, bultos y número de BL citado. Cada discrepancia cita el BL: `✖ Lista de empaque: 860 bultos; el BL MEDUQ8812345 dice 850 CARTONS.`
- De la factura saca también el número, el total y el Incoterm.
- Historial: marca los BL con discrepancias. La exportación a Excel trae la columna "Discrepancias del set".

## Novedades 1.1

- El lector entiende BL en tabla: etiquetas en una fila (`SHIPPER   CONSIGNEE`) y valores en columnas debajo.
- Pegar un BL en el cuadro vacío saca el extracto solo, sin pulsar el botón.
- Historial → **Exportar a Excel** (CSV con `;` y tildes correctas para Excel en español).
- Ajustes → **Hacer copia de seguridad / Recuperar copia**. Al recuperar se suman extractos; si un BL está repetido, se queda el más reciente.
- El icono de Om aparece en el propio `.exe` y en la barra de tareas.

Qué no hace: entrar a portales, enviar WhatsApp o correo. Eso es dClaude.

## Descargar el instalador

GitHub → pestaña **Actions** → **Om PC (Windows)** → la última ejecución en verde → **Artifacts → Om-Windows**.
Dentro vienen:
- `Om-Instalador-<versión>.exe`: instala con acceso directo en el escritorio.
- `Om-Portable-<versión>.exe`: se abre sin instalar.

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
