import type { Metadata } from 'next';
import Gallery from '@/components/gallery/Gallery';

export const metadata: Metadata = {
  title: 'Gallery | TOP-X',
  description: 'Photos from TOP-X contests and guidance sessions, and the sponsors who make them possible.'
};

export default function GalleryPage() {
  return <Gallery />;
}
