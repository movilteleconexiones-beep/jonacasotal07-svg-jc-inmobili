# Integración JCO Contable

El alojamiento y dominio existentes se comparten. El repositorio contable permanece privado. El artefacto estático se obtiene de una compilación aprobada, nunca de una rama mutable durante producción.

Contrato de despliegue:
- Ruta /contable/ bajo el mismo origen.
- QA usa exclusivamente el proyecto contable de pruebas; no publicar el alta QA en producción.
- El artefacto contiene solo index.html, panel.js y panel.css; sin claves administrativas.
- La integración comercial exige autorización de licencia en servidor y mapeo explícito de empresas; no confiar en parámetros del navegador.
- La sincronización usa identificadores idempotentes, reversión auditable y reintentos.
- No activar Wompi ni modificar producción antes de validar QA.

Pendiente: transporte autenticado del artefacto privado al build existente, prueba de rutas, integración de identidad y licencias.
