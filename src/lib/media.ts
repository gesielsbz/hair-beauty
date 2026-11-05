export const MEDIA_BUCKET = "professional-media";
export type MediaKind = "avatar" | "cover";
export function professionalMediaUrl(id: string) {
  return `/api/public/media/${id}`;
}
