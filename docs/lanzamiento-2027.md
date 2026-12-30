# Lanzamiento 2027 en Colombia

Tarifas mensuales en COP por empresa. Cada producto tiene dos niveles. Los valores integrales son precios de catálogo y requieren validar los permisos de ambos productos antes de venderlos.

| Producto | Básico | Profesional |
|---|---:|---:|
| JCO Contable | 97.470 | 227.720 |
| INMOJCO | 167.470 | 397.720 |
| JCO Integral | 247.470 | 557.720 |
| Ahorro de Integral frente a compras separadas | 17.470 | 67.720 |

## Controles de salida

- Revisar el catálogo del servidor, la cotización, el valor en centavos enviado a Wompi y el recibo de cada plan. Preservar las órdenes previas y respetar las condiciones pactadas con clientes actuales.
- Verificar la decisión fiscal de 2027 antes de abrir el cobro. Aplicar ops/inmojco-monthly-2027.sql únicamente en la base inmobiliaria verificada a partir del 1 de enero, hora colombiana. Confirmar que las nuevas cotizaciones devuelven 16.747.000 y 39.772.000 centavos.
- Verificar en Integral una sola orden y un solo recibo por pago, acceso a ambos productos de la misma empresa y renovación por un único período incluso cuando el proveedor reintente. Probar rechazo, expiración y reembolso. Definir cupos contables del paquete expresamente.
- Medir conversión desde la prueba gratuita, renovaciones, motivos de abandono y coste de soporte por empresa y plan. Comparar cohortes de clientes similares antes de otro aumento.

## Competencia y desarrollo

Las funciones descritas por cada proveedor son referencias comerciales. Validar primero la cobertura interna con una demostración de punta a punta. Las prioridades indican el orden sugerido de desarrollo.

| Referente | Capacidad a contrastar | Entrega propuesta | Criterio de aceptación |
|---|---|---|---|
| [GestRent](https://gestrent.com/) | Cruce bancario de arriendos y portales | P1. Reutilizar la importación CSV y comparar referencia, saldo y contrato. Separar abonos parciales y coincidencias ambiguas. | Importar dos veces el archivo genera un solo recaudo por movimiento aprobado. La reversión conserva la trazabilidad hasta la liquidación. |
| [Bivrio](https://bivrio.co/modulos/rentals) | Alertas de mora y cartas | P1. Plantillas de cobro con vista previa, historial y exclusión de obligaciones pagadas o en disputa. | Un pago antes del envío cancela el aviso pendiente. |
| [Alegra](https://www.alegra.com/colombia/contabilidad/precios/) | Facturación recurrente y multimoneda | P1. Generar borradores mensuales por contrato. P3. Modelar moneda de origen, tasa y diferencia en cambio. | Un borrador por concepto, contrato y período, sin emisión fiscal automática sin validación. |
| [PREN Connect](https://prenconnect.com/co/precios) | Documentos, aprobaciones y firma | P2. Completar contratos con datos del inmueble y las partes. Vincular aprobaciones a la versión exacta. | Editar el documento invalida su aprobación anterior. Guardar evidencia de firma por parte y versión. |
| [Redbot](https://www.redbot.app/pricing) | Atención con IA y distribución en portales | P2. Captar interesados en WhatsApp y derivar al asesor. Conectar primero un portal autorizado. | Una conversación genera un prospecto sin duplicados. Retirar un inmueble desactiva su publicación externa y las recomendaciones del asistente. |
| [Loggro](https://promo.loggro.com/software-contable) | Inventario, bodegas, POS y nómina | P3. Validar demanda de comercio y nómina por separado antes de crear módulos. | Probar kardex y devoluciones contra contabilidad. Validar la nómina y su integración electrónica antes de ofrecerla. |

## Piloto Integral

Seguir cada movimiento desde extracto hasta contrato, recibo, asiento balanceado y estado de cuenta del propietario. Exigir aprobación humana ante ambigüedad, impedir cruces entre empresas y conservar auditoría. Medir tiempo de conciliación, porcentaje de coincidencias correctas y ajustes manuales. Bloquear la salida ante duplicados o diferencias contables.
