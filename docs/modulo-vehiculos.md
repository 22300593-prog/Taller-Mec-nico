# Taller Oro · Módulo de Vehículos

Extensión incremental de Clientes y Talleres. Se conservan autenticación JWT, roles, utilidades de normalización, arquitectura Vista → Facade → Repository y documentación de las fases anteriores.

## SPEC VEH-OWN-20261103 · Identidad y propietario único

Estado: validada en pruebas unitarias e integración MySQL aislada; UI de navegador no ejecutada. Solicitud: completar validación de duplicados y asociaciones conservando arquitectura, permisos y datos existentes.

Contexto confirmado: API Express/MySQL y frontend Vue 3 JSX (la referencia React de `spec/Agents/AGENTS.md` está desactualizada). Se aplican SPEC, alcance, seguridad, contratos y persistencia de `spec/Skills/skill.md` v1.0.0; las APIs específicas de Spring no corresponden a este proyecto. `spec/Frontend/frontend.md` y `spec/engineer/Engineer.md` están vacíos: los especialistas actúan con responsabilidades explícitas, sin configuración inventada.

Diagnóstico previo: ya funcionan normalización y validación sintáctica de VIN/placa, índices únicos de ambos identificadores, permisos y transacciones de alta. Faltan distinguir propietario en los mensajes, impedir un segundo propietario y proteger esa regla en la base. La PK `(customer_id,vehicle_id)` solo evita repetir la pareja. El selector existente excluye únicamente asociaciones con el cliente seleccionado.

| Requisito / aceptación | Diseño y tarea | Comprobación |
|---|---|---|
| VEH-REQ-001 / AC-001: Dado VIN **o** placa existentes normalizados, al registrar con el mismo cliente se rechaza con 409 y `Este vehículo ya se encuentra registrado`. | Consulta de identidad antes de insertar y traducción de conflictos concurrentes; conservar UNIQUE VIN/placa. | Alta válida, normalización, duplicado por cada identificador y carreras. |
| VEH-REQ-002 / AC-002: Si cualquier identificador o vehículo corresponde a otro cliente, impedir alta/asociación con mensaje de pertenencia y conservar relaciones. | Priorizar conflicto con otro dueño; comprobar asociaciones bajo bloqueo del vehículo; añadir UNIQUE(vehicle_id). | Mismo cliente, otro cliente, identificadores cruzados, asociación concurrente y ausencia de cambios/auditoría de éxito al rechazar. |
| VEH-REQ-003 / AC-003: Solo vehículos sin propietario se ofrecen para asociar; permisos y taller siguen vigentes. | Cambiar predicado de elegibles y texto del formulario; mantener autorización backend y errores visibles. | Elegibles, rechazo fuera de alcance, build frontend y pruebas de permisos existentes. |
| VEH-REQ-004 / AC-004: La migración no borra ni transfiere asociaciones antiguas. | Migración incremental que detecta múltiples dueños antes de añadir unicidad y se detiene si existen; schema nuevo coherente. | Inspección y pruebas MySQL aisladas de constraints/migración si hay entorno. |

Incluido: módulo de vehículos, restricciones de datos, pruebas y esta guía. Excluido: cambio de arquitectura/dependencias, transferencia de propietarios, limpieza automática de datos o despliegue/migración sobre bases reales.

Coordinación: orquestador responsable de SPEC, integración y revisión; `engineer` posee backend de vehículos, pruebas y SQL; `vue3_frontend_spec` posee formulario Vue. Sin edición simultánea de archivos compartidos. Definition of Done: criterios cubiertos por pruebas pertinentes, build válido, revisión de datos/permisos y declaración explícita de verificaciones no ejecutadas.

## Funcionalidades

| Sección | Implementación | Resultado |
|---|---|---|
| Clientes | Acción **ASOCIAR VEHÍCULO** solamente en clientes ACTIVO y para personal autorizado. | Muestra nombre, correo y teléfono del cliente seleccionado. |
| Registro | VIN, placa, marca, modelo, año, versión, color obligatorio, kilometraje opcional y taller. | Vehículo y asociación inicial se guardan juntos; estatus inicial ACTIVO. |
| Asociación existente | Consulta paginada de vehículos ACTIVO del mismo taller, sin ningún cliente asociado. | No se duplican vehículos ni relaciones. |
| Vehículos | Cliente, placa, VIN, marca, modelo, año, versión, color, kilometraje, estatus y taller. | Búsqueda, filtros por taller/marca/estatus, ordenamiento y hasta 10 registros por página. |
| Catálogo | Opción administrativa visible **Catálogo de vehículos**. | Administrador registra combinaciones marca/modelo/año/versión y mantiene estatus. |
| Estatus | Administrador cambia el estatus desde el listado. | No se eliminan vehículos; solo pueden asignarse estatus disponibles. |
| Recepcionista | Edición de expediente y asociación de cliente a talleres autorizados. | No puede activar/suspender clientes ni administrar catálogos. |

## Roles y permisos

Los códigos internos existentes se conservan: `SYSTEM_ADMIN`, `RECEPTIONIST`, `SECRETARY`, `CLIENT`, `MECHANIC`. No se crea otro sistema de roles.

| Operación | Administrador | Recepcionista | Otros roles |
|---|---|---|---|
| Consultar vehículos | Todos los talleres; `vehicles.view`. | Solo talleres en `user_workshops`; `vehicles.view`. | Sin acceso al nuevo módulo. |
| Registrar vehículos | `vehicles.register`. | `vehicles.register`, cliente y taller dentro de su alcance. | Prohibido. |
| Asociar vehículos | `vehicles.associate`. | `vehicles.associate`, mismo taller autorizado. | Prohibido. |
| Mantener marcas/modelos/años/versiones | `vehicles.catalog.manage`. | Prohibido. | Prohibido. |
| Mantener catálogo/cambiar estatus del vehículo | `vehicles.status.manage`. | Prohibido. | Prohibido. |
| Actualizar cliente | `customers.update`. | `customers.update`, solamente clientes de sus talleres. | Se conserva el perfil propio del Cliente. |
| Asociar cliente a taller | `customers.workshop.associate`. | `customers.workshop.associate`, origen y destino autorizados. | Sin nuevos permisos. |
| Activar/suspender cliente | Se mantiene el acceso administrativo existente. | Prohibido. | Prohibido. |

El frontend consulta rol y permisos; todas las rutas del módulo aplican nuevamente `authenticate`, `allowRoles` y `allow` en backend. No basta con ocultar botones. Secretaria conserva su registro de clientes, pero no recibe permisos de Vehículos.

## Flujos

```mermaid
flowchart TD
  A[Login existente: JWT] --> B{Administrador o Recepcionista con permiso}
  B -->|No| X[401 o 403; sin acceso]
  B -->|Sí| C[Clientes: ASOCIAR VEHÍCULO]
  C --> D{Cliente existente y ACTIVO en alcance}
  D -->|No| Y[Rechazar operación]
  D -->|Sí| E[Mostrar cliente y talleres ACTIVO autorizados]
  E --> F[Registrar nuevo]
  E --> G[Seleccionar existente del mismo taller]
  F --> H[Marca → Modelo → Año → Versión desde MySQL]
  H --> I[Facade: normalización y validaciones]
  G --> I
  I --> J[Repository: transacción y consultas parametrizadas]
  J --> K[MySQL: vehículo + relación + audit_log]
  K --> L[Confirmación y listado paginado]
```

Un vehículo mantiene su taller explícito. La asociación existente se admite solo si cliente y vehículo comparten un taller ACTIVO y autorizado; solo puede existir un cliente asociado al vehículo. La clave compuesta impide repetir la misma relación y la unicidad del vehículo impide un segundo propietario. Cambiar el taller de un cliente no transfiere automáticamente los vehículos ni borra su historial. Recepcionista no ve nombres de clientes que ya no compartan el taller del vehículo.

Recepcionista puede agregar asociaciones de taller dentro de su alcance, sin quitar relaciones de otros talleres; Administrador conserva el cambio de taller existente. Asociar de nuevo el mismo taller no crea una relación ni actividad adicional.

Para registrar un cliente como Recepcionista se selecciona un taller autorizado durante el alta: expediente y relación se insertan en una transacción. Así el cliente permanece en su alcance y puede recibir vehículos. Si no tiene talleres asignados, el Administrador debe configurar `user_workshops` usando la estructura existente; no se concede alcance global por defecto.

## Catálogo relacionado

`vehicle_brands → vehicle_models → vehicle_model_years → vehicle_versions`

Los formularios de vehículos usan exclusivamente listas dependientes obtenidas del backend. Al cambiar una selección se limpian sus dependencias. Las respuestas obsoletas se ignoran para impedir que una consulta lenta sobrescriba una selección reciente.

Se incluyen solamente las marcas y modelos del ejemplo: VOLKSWAGEN/TIGUAN y AUDI/A3,A4,A5,Q3,Q5. El Administrador configura años y versiones reales en el apartado del catálogo. No se inventan versiones comerciales, ni existe un catálogo nacional completo precargado.

En «Catálogo de vehículos», el administrador puede consultar gratuitamente [Wenmar Open](https://open.wenmarpro.com/docs) por año, marca, modelo y versión. Al elegir una versión se completa el formulario; «Guardar versión» incorpora esa combinación al catálogo local mediante la operación existente. La fuente se consulta desde el navegador y se basa en datos de Estados Unidos, por lo que no garantiza cobertura de México ni de todos los vehículos. Si falta una opción o el servicio falla, permanece disponible la captura manual. La consulta externa no envía VIN, placas ni datos de clientes; sí depende de la conexión y disponibilidad del proveedor.

## Validaciones

| Dato / condición | Frontend | Backend / base de datos |
|---|---|---|
| VIN estándar | Mayúsculas, longitud 17 y patrón `[A-HJ-NPR-Z0-9]{17}`. | Regex `^[A-HJ-NPR-Z0-9]{17}$`; `UNIQUE(vin)` incluso con altas concurrentes. |
| Placa | Mayúsculas; se eliminan espacios y guiones. | 5–8 alfanuméricos, mínimo una letra y un número; `UNIQUE(plate)`. |
| Color | Obligatorio; máximo 60 caracteres. | Utilidad global de texto: trim, espacios simples, MAYÚSCULAS. |
| Kilometraje | Opcional; entero no negativo. | `NULL` si no se captura; entero no negativo dentro del rango seguro de JavaScript. |
| Catálogo seleccionado | Listas dependientes; campos obligatorios. | Se guarda solo `version_id`, validado contra MySQL; marca/modelo/año se resuelven desde su relación. |
| Cliente | Solo clientes ACTIVO. | Existencia, estatus y alcance comprobados en transacción con bloqueo de fila. |
| Taller | Solo los talleres ACTIVO del cliente dentro del alcance. | Relación cliente/taller, estatus, disponibilidad y alcance del usuario. |
| Alta de vehículo | ACTIVO visible, no editable. | Ignora cualquier estatus enviado e impone `ACTIVE` disponible. |
| Asociación repetida | Solo ofrece vehículos elegibles. | `PRIMARY KEY(customer_id,vehicle_id)` y `UNIQUE(vehicle_id)`; error 409 ante duplicado o propietario distinto. |
| Año de catálogo | Entero de 1886 hasta año actual + 1. | Misma validación; rango adicional 1886–2100 en MySQL. |
| Estatus | Código/nombre y disponibilidad. | Código normalizado; `ACTIVE/ACTIVO` protegido y siempre disponible. |
| Seguridad SQL | Parámetros de consulta. | Consultas parametrizadas, IDs positivos y lista cerrada de campos/direcciones de ordenamiento. |

La validación de placa es sintáctica genérica mexicana, no una comprobación oficial de expedición por estado o tipo de servicio. Este módulo requiere VIN estándar de 17 caracteres; no introduce un flujo de números de serie históricos no estándar. Se conserva la utilidad global sin modificar correos, contraseñas, JWT ni archivos.

## Tablas

| Tabla | Responsabilidad | Restricciones principales |
|---|---|---|
| `vehicle_brands` | Marca. | Nombre único. |
| `vehicle_models` | Modelos de una marca. | Marca + nombre únicos; FK marca. |
| `vehicle_model_years` | Años disponibles de un modelo. | Modelo + año únicos; FK modelo. |
| `vehicle_versions` | Versiones de un modelo/año. | Modelo-año + nombre únicos; FK año. |
| `vehicle_statuses` | Catálogo de estatus con disponibilidad. | Código único; ACTIVE protegido en Facade. |
| `vehicles` | Identidad, catálogo, color, kilometraje, estatus, taller y creador. | VIN/placa únicos; claves foráneas y fechas. |
| `customer_vehicles` | Asociación Cliente → Vehículo. | PK compuesta, vehículo único y usuario responsable. |
| `audit_log` existente | Altas, asociaciones, cambios de estatus y catálogo. | Actor, acción, entidad, descripción, datos JSON y fecha. |
| Clientes/Talleres existentes | Expedientes y alcance. | Se reutilizan `customers`, `workshops`, `customer_workshops`, `user_workshops`. |

No se agrega otra tabla de usuarios ni una segunda bitácora para Vehículos. Las acciones `VEHICULO_CREADO`, `VEHICULO_ASOCIADO`, `VEHICULO_ESTATUS_CAMBIADO`, `CATALOGO_VEHICULO_CREADO` y `ESTATUS_VEHICULO_GUARDADO` se registran en la misma transacción de la operación, con usuario responsable y referencias. Los cambios de Clientes siguen usando su auditoría existente.

## Endpoints

Todas las rutas se muestran con prefijo `/api`.

| Método | Ruta | Uso / permiso |
|---|---|---|
| GET | `/vehicles` | Página del listado; `vehicles.view`. |
| GET | `/vehicles/customers/:id` | Cliente ACTIVO y sus talleres autorizados. |
| PATCH | `/vehicles/:id` | Actualiza placa, color, kilometraje, versión y taller; opcionalmente corrige los nombres y apellidos del propietario visible. Requiere `vehicles.register` y, para editar el cliente, `customers.update`. |
| GET | `/vehicles/catalog/brands` | Marcas registradas. |
| GET | `/vehicles/catalog/models?brandId=` | Modelos de una marca. |
| GET | `/vehicles/catalog/years?modelId=` | Años de un modelo. |
| GET | `/vehicles/catalog/versions?yearId=` | Versiones de un modelo-año. |
| GET | `/vehicles/catalog/statuses` | Catálogo de estatus. |
| POST | `/vehicles` | Registro y asociación inicial; `vehicles.register`. |
| POST | `/vehicles/:id/customers` | Asociar existente, cuerpo `{customerId}`; `vehicles.associate`. |
| POST | `/vehicles/catalog` | Guardar combinación, cuerpo `{brand,model,year,version}`; Administrador. |
| POST / PUT | `/vehicles/catalog/statuses` / `/vehicles/catalog/statuses/:id` | Alta/edición, cuerpo `{code,name,enabled}`; Administrador. |
| PATCH | `/vehicles/:id/status` | Cambiar estatus, cuerpo `{statusId}`; Administrador. |
| GET | `/customers/:id` | Expediente completo para edición con alcance. No expone hash de contraseña. |
| PUT | `/customers/:id` | Ahora permite Recepcionista con `customers.update` y alcance. |
| PUT | `/customers/:id/workshop` | Ahora permite Recepcionista con permiso y destino autorizado. |
| POST | `/customers` | Taller inicial opcional para Administrador, obligatorio y autorizado para Recepcionista. |
| GET | `/workshops/options` | Para Recepcionista devuelve solo talleres autorizados ACTIVO. |

`GET /vehicles` acepta `page`, `limit` (máximo 10), `search`, `workshopId`, `statusId`, `brandId`, `customerId`, `eligibleCustomerId`, `orderBy` (`plate`, `vin`, `brand`, `year`, `createdAt`) y `sort` (`asc`, `desc`). Devuelve `{items,pagination:{page,limit,total,pages}}`. `COUNT` y `LIMIT/OFFSET` se ejecutan en MySQL; no se descarga todo el listado para paginar en el frontend Vue.

La búsqueda parcial por VIN o placa ignora mayúsculas, espacios y guiones. El listado muestra los datos del vehículo, su taller y el nombre del propietario visible en el alcance del usuario; si no existe uno visible, indica «Sin cliente en tu alcance». La búsqueda por cliente, marca o modelo mantiene su comportamiento existente. No se modifican los identificadores almacenados.

Desde el listado, «Editar» abre una ficha con VIN de solo lectura y permite actualizar placa, color, kilometraje, versión y taller. Para cambiar el taller debe haber un único propietario y el nuevo taller debe estar activo, autorizado y asociado a ese cliente. Si el usuario tiene `customers.update` y el propietario es visible, puede corregir nombres y apellidos en su expediente: el cambio se refleja en sus demás vehículos, no reasigna la propiedad. El servidor limita el acceso al taller autorizado, rechaza campos ajenos (incluido VIN), valida datos y registra valores anteriores y posteriores en `audit_log`, en la misma transacción que las modificaciones. Al guardar se muestra la ficha actualizada. El cambio reutiliza `vehicles.register` y no añade tablas ni permisos.

El administrador puede desactivar un vehículo ACTIVO mediante «Desactivar» o seleccionando SUSPENDIDO en el listado. Ambas acciones abren una confirmación; cancelar no envía el cambio. Al confirmar, el servidor exige `vehicles.status.manage`, valida que el estatus exista y esté habilitado, y registra el estado anterior y el nuevo en la bitácora dentro de la misma transacción. Un cambio repetido devuelve 409 sin generar otro registro. El vehículo, sus asociaciones y su historial se conservan; el administrador puede volver a seleccionar ACTIVO. Los demás estatus existentes siguen disponibles según su configuración.

## Métodos y archivos

| Archivo / método | Qué hace | Cómo se implementa |
|---|---|---|
| `frontend/src/vehicles.jsx`: `VehicleAdministration` | Listado, filtros, estatus y selección de cliente. | Consulta una página y reutiliza Bootstrap y estilos existentes. |
| `VehicleAssociation` | Contexto del cliente y dos modalidades de asociación. | Modal con pestañas de registro nuevo/existente. |
| `CatalogFields` / `useRemote` | Selecciones dependientes y consultas seguras ante cambios rápidos. | Cada selección usa su endpoint; cancela aplicación de respuestas anteriores. |
| `VehicleForm` | Validación visual y alta. | Envía `customerId`, `workshopId`, `versionId` y datos del vehículo. |
| `VehicleCatalogAdministration` / `StatusCatalog` | Catálogos administrativos visibles. | Requieren rol/permisos, guardan en backend y refrescan consultas. |
| `backend/src/modules/vehicles/vehicleRoutes.js` | Adaptador HTTP. | JWT, rol, permiso, parámetros estrictos y errores 400/403/404/409. |
| `VehicleFacade.validate/create/associate` | Reglas de negocio. | Normaliza; valida cliente/taller/versión; registra y audita atómicamente. |
| `VehicleFacade.saveCatalog/saveStatus/changeStatus` | Catálogo y estatus. | Reutiliza relaciones existentes; protege ACTIVE; registra actividad. |
| `VehicleRepository.page/catalog` | Lecturas de MySQL. | Parámetros, joins, scope de taller, filtros, orden y paginación. |
| `VehicleRepository.transaction/insert/associate/log` | Escrituras relacionadas y auditoría. | Commit conjunto o rollback; UNIQUE arbitra altas concurrentes. |
| `frontend/src/main.jsx` | Integra navegación y acción en Clientes. | Carga el expediente completo para editar; diferencia edición de suspensión. |
| `backend/src/server.js` | Monta rutas y extiende permisos de Clientes. | Conserva autenticación y módulos existentes. |
| `CustomerRepository` / `CustomerAdministrationFacade` | Alta con taller inicial y edición habilitada. | Transacciones de relaciones y corrección de alias SQL reservado en duplicados. |
| `frontend/src/styles.css` | Ajustes mínimos de Vehículos. | Flex-wrap y tablas responsivas, sin rediseñar otras pantallas. |
| `database/schema.sql` / migración | Instalación nueva / existente. | Siete tablas nuevas y permisos, sin recrear las existentes. |
| `backend/test/vehicles.test.js` | Validación unitaria. | VIN, placa, color, kilometraje, IDs y cliente. |
| `backend/test/vehicles.integration.js` | Verificación real opt-in. | Base QA temporal, MySQL/API y navegador opcional; limpieza al finalizar. |

## Instalación y verificación

En una instalación existente aplica **una vez** `database/migrations/20261008_vehicle_module.sql`, después de las migraciones anteriores. En una instalación nueva la estructura ya está en `database/schema.sql`. No se deben volver a ejecutar los CREATE sobre tablas existentes.

Para instalaciones con el módulo existente, aplica después **una vez** `database/migrations/20261103_vehicle_single_owner.sql`. Primero muestra vehículos con varios clientes; el `ALTER TABLE` falla sin borrar ni reasignar relaciones si existen conflictos. Estos requieren una decisión manual del responsable de los datos antes de volver a aplicar la migración. La garantía de propietario único en base de datos requiere esta migración; no se ejecutó sobre bases reales durante este cambio. La instalación nueva ya incluye la restricción.

```sh
node --test backend/test/vehicles.test.js
npm run build --prefix frontend
```

Integración real desde la raíz: establecer `VEHICLE_TEST_DB_PASSWORD` con la clave local de MySQL root y ejecutar `node --test backend/test/vehicles.integration.js`. La prueba crea una BD `taller_oro_vehicles_qa_<pid>` y la elimina al terminar. No apunta a clientes de la aplicación.

Para verificar también las pantallas: app existente en `http://localhost:5173`, `VEHICLE_UI_TEST=1` y `VEHICLE_PLAYWRIGHT_MODULE` apuntando al módulo Playwright disponible. `VEHICLE_BROWSER_CHANNEL=chrome` permite usar Chrome instalado. Se generan capturas temporales en `/tmp/taller-vehicles-qa`; no se suben datos ni credenciales de prueba a Git.

La instalación local conserva los clientes/talleres existentes: ningún cliente se activa ni se inventan talleres para habilitar el módulo. Antes de registrar un vehículo se necesita un cliente ACTIVO asociado a un taller ACTIVO, y años/versiones configurados en el catálogo.

## Evidencia de validación · 3 de noviembre de 2026

| Comprobación | Evidencia / resultado |
|---|---|
| Reglas unitarias | `env -u NODE_OPTIONS node backend/test/vehicles.test.js`: 8/8 aprobadas. Normalización, entradas, permisos de cliente, propietario y traducción de carreras. |
| API y MySQL 8.4 aislado | `env -u NODE_OPTIONS VEHICLE_TEST_DB_PASSWORD=<clave-QA> node backend/test/vehicles.integration.js`: 8/8 aprobadas (suite y siete subcasos). Altas simultáneas de mismo cliente y distintos clientes/talleres, propietario único, huérfano asociable, conservación de vínculos/auditoría tras 409, permisos, listados y migración legacy. |
| Frontend | `npm run build --prefix frontend`: aprobado. Guardas de doble envío y errores del backend revisados en código. |
| Higiene | `git diff --check`: aprobado por engineer. Sin dependencias ni arquitectura nuevas. |
| Pendiente operativo | Aplicar migración incremental una vez a instalaciones existentes, tras revisión de asociaciones legacy. No se modificaron bases reales. |
| Límite de verificación | Pruebas opcionales de navegador actualizadas, pero no ejecutadas. El contenedor MySQL temporal sin volúmenes fue eliminado y las bases QA limpiadas. |

`NODE_OPTIONS` del entorno agrupaba resultados de pruebas por archivo; se retiró solo de estos procesos para obtener evidencia de cada caso. La contraseña QA debe proporcionarse por entorno sin registrarla en el repositorio.

### Revisión de la consulta por VIN o placa

Se verificó en la interfaz local que una placa y un VIN de prueba con minúsculas, espacios y guiones devuelven el vehículo junto con su cliente y taller; una búsqueda sin coincidencias mostró el estado vacío. Las pruebas unitarias pasaron 9/9 y la compilación del frontend fue satisfactoria. La integración con MySQL en una base QA temporal pasó sus siete subcasos, incluidos búsqueda normalizada y aislamiento por taller; la suite elimina esa base al terminar. Estas comprobaciones no modifican la estructura ni los datos de la base de la aplicación.
