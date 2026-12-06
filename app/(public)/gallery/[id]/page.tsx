import type { Metadata } from 'next';
import GalleryEvent from '@/components/gallery/GalleryEvent';

export const metadata: Metadata = {
  title: 'Gallery Event | TOP-X',
  description: 'Event description and photo collection from TOP-X.'
};

export default async function GalleryEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GalleryEvent id={id} />;
}
