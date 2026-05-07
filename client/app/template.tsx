'use client';

import { useEffect, useRef } from 'react';
import { animate } from 'animejs';

/**
 * template.tsx — re-monte à chaque navigation dans Next.js App Router.
 * Joue une animation d'entrée "square hesitate" (clip-path depuis le centre).
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Circle IN from top-right — le cercle part du coin haut-droit et s'étend
    animate(el, {
      clipPath: [
        'circle(0% at top right)',
        'circle(150% at top right)',
      ],
      duration: 800,
      ease: 'cubicBezier(0.25, 1, 0.30, 1)',
    });
  }, []);

  return (
    <div
      ref={ref}
      style={{ clipPath: 'circle(0% at top right)' }}
    >
      {children}
    </div>
  );
}
