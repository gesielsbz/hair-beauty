export const PORTFOLIO_BUCKET = "professional-portfolio";
export const PORTFOLIO_MAX_BYTES = 5 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export interface PortfolioItem { id: string; storage_path: string; caption: string }
export function portfolioFileExtension(file: { type: string; size: number }) {
  const extension = EXTENSIONS[file.type];
  if (!extension) throw new Error("Escolha uma foto JPG, PNG ou WebP.");
  if (file.size > PORTFOLIO_MAX_BYTES) throw new Error("A foto deve ter no máximo 5 MB.");
  if (file.size === 0) throw new Error("A foto está vazia.");
  return extension;
}