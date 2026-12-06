'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const registry = read('lib/api/route-registry.cjs');

test('gallery API exposes public reads and admin-only writes', () => {
  for (const route of ["app.get('/api/gallery'", "app.get('/api/gallery/events/:id'", "app.get('/api/gallery/image/:id'"]) {
    assert.ok(registry.includes(route), `missing public route ${route}`);
  }
  for (const route of [
    "app.post('/api/admin/gallery/categories'",
    "app.put('/api/admin/gallery/categories/:id'", "app.delete('/api/admin/gallery/categories/:id'",
    "app.get('/api/admin/gallery'", "app.post('/api/admin/gallery/events'", "app.put('/api/admin/gallery/events/:id'",
    "app.delete('/api/admin/gallery/events/:id'", "app.post('/api/admin/gallery/events/:id/photos'",
    "app.delete('/api/admin/gallery/photos/:id'", "app.post('/api/admin/gallery/sponsors'",
    "app.put('/api/admin/gallery/sponsors/:id'", "app.delete('/api/admin/gallery/sponsors/:id'"
  ]) {
    assert.ok(registry.includes(route), `missing admin route ${route}`);
  }
  // Admin routes must sit after the /api/admin guard so requireAdmin protects them.
  const guard = registry.indexOf("app.use('/api/admin', (req, res, next)");
  assert.ok(guard > 0);
  for (const route of ["app.post('/api/admin/gallery/categories'", "app.delete('/api/admin/gallery/categories/:id'", "app.post('/api/admin/gallery/events'"]) {
    assert.ok(registry.indexOf(route) > guard, `${route} must be protected by the admin guard`);
  }
});

test('gallery tables are created with the rest of the PostgreSQL schema', () => {
  for (const table of ['topx_gallery_events', 'topx_gallery_sponsors', 'topx_gallery_images', 'topx_gallery_categories']) {
    assert.match(registry, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test('gallery image validation accepts real images and rejects spoofed ones', () => {
  const start = registry.indexOf('const GALLERY_MAX_PHOTOS_PER_EVENT');
  const end = registry.indexOf('async function loadGalleryCategories');
  const api = new Function('Buffer', `${registry.slice(start, end)}; return { parseGalleryImage, normalizeGalleryEventInput, normalizeGalleryCategoryInput };`)(Buffer);
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString('base64');
  assert.ok(api.parseGalleryImage(jpeg, 1024).mime);
  assert.ok(api.parseGalleryImage('data:image/jpeg;base64,' + Buffer.from('not an image').toString('base64'), 1024).error);
  assert.ok(api.parseGalleryImage('data:image/svg+xml;base64,PHN2Zz4=', 1024).error);
  assert.ok(api.normalizeGalleryEventInput({ title: 'x', date: '2025-01-01' }).error);
  assert.equal(api.normalizeGalleryEventInput({ title: 'x', category: 'guidance', date: '2025-01-01' }).event.category, 'guidance');
  assert.equal(api.normalizeGalleryEventInput({ title: 'x', category: 'custom-category', date: '2025-01-01' }).event.category, 'custom-category');
  assert.equal(api.normalizeGalleryCategoryInput({ label: 'Workshops' }).category.label, 'Workshops');
  assert.ok(api.normalizeGalleryCategoryInput({ label: '' }).error);
});

test('gallery categories are returned to both clients and protected against unsafe deletion', () => {
  assert.match(registry, /categories,\s*stats:/);
  assert.match(registry, /data->>'category' = \$\{req\.params\.id\}/);
  assert.match(registry, /At least one gallery category must remain/);
  assert.match(read('admin/app/gallery/page.tsx'), /Categories become filters on the public Gallery page/);
  assert.match(read('admin/app/gallery/page.tsx'), /categories\.map\(category => <option/);
  assert.match(read('components/gallery/Gallery.tsx'), /\.\.\.categories\.map\(category => \[category\.id, category\.label\]/);
});

test('API bridge can return binary image bodies', () => {
  assert.match(read('lib/next-api-bridge.cjs'), /value instanceof Uint8Array/);
});

test('gallery is linked from the navbar, footer and admin sidebar', () => {
  assert.match(read('components/legacy-src/components/shell/AppHeader.jsx'), /href="\/gallery"/);
  assert.match(read('components/legacy-src/components/shell/AppFooter.jsx'), /href="\/gallery"/);
  assert.match(read('admin/src/components/Sidebar.tsx'), /href: '\/gallery'/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'app/(public)/gallery/page.tsx')));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'admin/app/gallery/page.tsx')));
});

test('public gallery content is loaded from admin-managed API data only', () => {
  const shared = read('components/gallery/gallery-shared.ts');
  const gallery = read('components/gallery/Gallery.tsx');
  const event = read('components/gallery/GalleryEvent.tsx');

  assert.doesNotMatch(shared, /FEATURED_EVENTS|withFeatured|rookie-rumble/);
  assert.match(gallery, /setEvents\(data\.events \|\| \[\]\)/);
  assert.match(gallery, /setSlides\(Array\.isArray\(data\.slides\) \? data\.slides : \[\]\)/);
  assert.match(event, /fetch\(`\/api\/gallery\/events\/\$\{encodeURIComponent\(id\)\}`/);
  assert.doesNotMatch(event, /FEATURED_EVENTS/);
  assert.doesNotMatch(gallery, /lead/);
  assert.doesNotMatch(read('components/gallery/gallery-polish.css'), /\.tgx-card\.lead/);
});
