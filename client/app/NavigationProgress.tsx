'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { animate } from 'animejs';

/**
 * Barre de progression fine en haut de page — s'anime à chaque changement de route.
 * Style : violet → cyan gradient, inspiré des progress bars de GitHub/YouTube.
 */
export default function NavigationProgress() {
  const pathname = usePathname();
  const barRef   = useRef<HTMLDivElement>(null);
  const glowRef  = useRef<HTMLDivElement>(null);
  const isFirst  = useRef(true);

  useEffect(() => {
    // Ne pas jouer l'animation au premier rendu
    if (isFirst.current) { isFirst.current = false; return; }

    const bar  = barRef.current;
    const glow = glowRef.current;
    if (!bar || !glow) return;

    // Reset
    bar.style.width   = '0%';
    bar.style.opacity = '1';
    glow.style.opacity = '1';

    // Phase 1 — avance rapidement jusqu'à 80 %
    const progress = animate(bar, {
      width: ['0%', '80%'],
      duration: 400,
      ease: 'outCubic',
    });

    // Phase 2 — complète jusqu'à 100 % puis disparaît
    progress.then(() => {
      animate(bar, {
        width: '100%',
        duration: 200,
        ease: 'outQuad',
      }).then(() => {
        animate([bar, glow], {
          opacity: 0,
          duration: 300,
          ease: 'outQuad',
        });
      });
    });

    animate(glow, {
      width: ['0%', '100%'],
      duration: 600,
      ease: 'outCubic',
    });
  }, [pathname]);

  return (
    <div className="fixed top-0 left-0 right-0 z-[9999] pointer-events-none">
      {/* Barre principale */}
      <div
        ref={barRef}
        style={{
          height: '2px',
          width: '0%',
          opacity: 0,
          background: 'linear-gradient(90deg, #7c3aed, #06b6d4, #7c3aed)',
          backgroundSize: '200% 100%',
          boxShadow: '0 0 8px #7c3aed, 0 0 20px #7c3aed44',
          borderRadius: '0 2px 2px 0',
          transition: 'none',
        }}
      />
      {/* Halo lumineux derrière la barre */}
      <div
        ref={glowRef}
        style={{
          height: '1px',
          width: '0%',
          opacity: 0,
          background: 'linear-gradient(90deg, transparent, #7c3aed55, transparent)',
          position: 'absolute',
          top: 0,
        }}
      />
    </div>
  );
}
