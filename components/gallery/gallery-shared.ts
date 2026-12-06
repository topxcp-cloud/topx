export type GalleryCategory = {
  id: string;
  label: string;
};

export type GalleryEventSummary = {
  id: string;
  title: string;
  category: string;
  date: string;
  description: string;
  coverUrl: string;
  photoCount: number;
};

export type GalleryEventDetail = GalleryEventSummary & {
  photos: { id: string; url: string }[];
};

export type GallerySponsor = {
  id: string;
  name: string;
  website?: string;
  tagline?: string;
  logoUrl?: string;
};

export function formatGalleryDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
