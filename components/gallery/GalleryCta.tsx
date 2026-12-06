import { ArrowRight } from 'lucide-react';
import { GALLERY_SOCIALS } from '../layout/social-links';

export default function GalleryCta() {
  return (
    <section className="tgx-cta" aria-labelledby="tgx-cta-title">
      <div className="tgx-wrap">
        <div className="tgx-ctabox">
          <h2 id="tgx-cta-title">Ready to be part of our <em>story</em>?</h2>
          <p>Join fellow students solving problems, building habits and celebrating every achievement together.</p>
          <a className="tgx-join" href={GALLERY_SOCIALS[1].href} target="_blank" rel="noreferrer">
            Join our community <ArrowRight size={18} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
