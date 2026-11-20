/** Foto do "Meu perfil" (#298): JPG, PNG ou WebP até 5 MB, conferido no navegador e no servidor. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp"] as const
export type PhotoMime = (typeof PHOTO_MIMES)[number]
export const PHOTO_EXTENSIONS: Record<PhotoMime, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
export const PHOTO_INVALID = "Envie uma imagem JPG, PNG ou WebP de até 5 MB."
