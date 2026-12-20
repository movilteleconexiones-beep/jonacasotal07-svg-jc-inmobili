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

## Compilación QA

Ejecutar `npm run build:accounting:qa` únicamente en QA. Variables de build:

- JCO_DEPLOY_TARGET=qa
- JCO_ARTIFACT_REVISION=0f5f7e160c6ec9647470486aea649b3b5251107d
- JCO_ARTIFACT_SHA256: huella aprobada generada con scripts/accounting-artifact-digest.mjs sobre qa-dist.
- JCO_ARTIFACT_READ_TOKEN: credencial de solo lectura de Contents del repositorio privado jco-contable; nunca usar prefijo VITE_ ni registrar el valor.

Mantener el comando de producción sin cambios. No desplegar el alta QA en el dominio comercial. Verificar /contable/ y recursos relativos en el entorno de prueba antes de certificar.
