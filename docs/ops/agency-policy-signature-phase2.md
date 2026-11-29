# #476 — fase 2: evidencia de firma, propuesta para revisión

No instalar en producción. No se han incorporado documentos revisados, firmas, verificaciones de representantes ni nuevas autorizaciones G07. La fase 1 genera borradores. La fase 2 requiere evidencia de identidad/representación real y revisión de texto aplicable.

## Contrato técnico
- El responsable completa sus datos y revisa el documento exacto. Un canal protegido de revisión valida identidad, representación y contenido; nunca se infiere la representación solo por rol.
- El servidor conserva bytes UTF-8 y SHA-256 del texto revisado, sin permitir alteración; la revocación es unilateral. El cliente debe mostrar los bytes exactos y pedir aceptación explícita. No reutilizar firmas ajenas.
- Solo propietario activo de la misma organización, con settings.edit y representación verificada, puede firmar. TOTP reciente (5 minutos), JWT AAL2 y sesión Auth viva; no usar user_metadata. Firma electrónica, no certificado digital. El registro es privado, incluye hash, versión, usuario, sesión y fecha. Reintento idempotente.
- La publicación es otra transacción: validar firma y estado, servir versión inmutable en HTTPS, cotejar SHA-256 del documento servido, asociar URL exacta a G07 y conservar versiones/recibos. No cambiar G07 hasta completar esa fase y pruebas. Revocar captación de modo fail-closed si procede. El nombre/slug mutable no debe ser clave histórica.
- No habilitar firma si el texto, identidad, sesión MFA o esquema de representación no están validados. No requerir pago ni código de plan distinto: BASIC, PRO y LIFETIME comparten permiso.

## Validaciones restantes
1. Revisar contenido mínimo (Decreto 1074 art. 2.2.2.25.3.1) y método de firma confiable y apropiado (arts. 2.2.2.47.3–4, Ley 527 art. 7). Verificar identidad y aceptación del mecanismo; no prometer certificación legal automática.
2. Implementar interfaz TOTP/validación de representación y revisión, entrega y descarga del documento exacto, versión y hash visible. No aceptar texto arbitrario del navegador como documento revisado.
3. Prueba SQL en clon con ACL, autenticación negativa y rollback; prueba real JWT/TOTP con dos tenants, versión incorrecta, reintento y revocación. Revisar restricciones de RLS y triggers.
4. Implementar ruta pública sin datos de evidencia privada, publicación transaccional y revocación integrada con G07; probar URL real y recibos, sin modificar políticas existentes.
