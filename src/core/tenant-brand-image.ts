import { extractTenantPalette } from './tenant-palette';

export const BRAND_IMAGE_BUCKET = 'jco-brand-public';
export const BRAND_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export type BrandImageKind = 'logo' | 'hero';
const types: Record<string, string> = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export interface PreparedBrandImage {
  blob: Blob;
  palette: ReturnType<typeof extractTenantPalette> | null;
}

export function validateBrandImage(file: Pick<Blob, 'type' | 'size'>) {
  if (!Object.hasOwn(types, file.type)) throw new Error('Selecciona una imagen PNG, JPG o WEBP.');
  if (file.size <= 0 || file.size > BRAND_IMAGE_MAX_BYTES) throw new Error('La imagen debe pesar entre 1 byte y 5 MB.');
}

export function brandImagePath(orgId: string, kind: BrandImageKind, id: string, mime: string) {
  if (!UUID.test(orgId) || !UUID.test(id) || (kind !== 'logo' && kind !== 'hero') || !Object.hasOwn(types,mime))
    throw new Error('Ruta de imagen inválida.');
  return orgId + '/' + kind + '/' + id + '.' + types[mime];
}

/** Decode actual image bytes, scale, re-encode (strips original metadata), then sample the local canvas. */
export async function prepareBrandImage(file: File, kind: BrandImageKind): Promise<PreparedBrandImage> {
  validateBrandImage(file);
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 40000000)
      throw new Error('La imagen es demasiado grande. Usa una resolución menor.');
    const max = kind === 'logo' ? 768 : 2048;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no permite preparar imágenes.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let palette: PreparedBrandImage['palette'] = null;
    if (kind === 'logo') {
      const sample = document.createElement('canvas');
      sample.width = sample.height = 96;
      const sampleCtx = sample.getContext('2d', {willReadFrequently:true});
      if (sampleCtx) {
        sampleCtx.drawImage(canvas, 0, 0, 96, 96);
        try { palette = extractTenantPalette(sampleCtx.getImageData(0,0,96,96).data); }
        catch { /* monochrome or transparent logo: preserve manual color controls */ }
      }
    }
    const blob = await new Promise<Blob>((resolve,reject) =>
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('No se pudo convertir la imagen.')), 'image/webp', 0.88));
    validateBrandImage(blob);
    return {blob,palette};
  } finally { bitmap.close(); }
}
