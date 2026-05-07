import { useEffect, useRef } from 'react';

/**
 * Observe un conteneur et anime ses enfants en stagger dès qu'il entre dans le viewport.
 * Utilise anime.js v4 pour le stagger.
 *
 * @param selector Sélecteur CSS des enfants à animer (ex: '.card')
 * @param options  Options de personnalisation
 * @returns ref à attacher au conteneur parent
 */
export function useStaggerReveal<T extends HTMLElement = HTMLDivElement>(
  selector = '*',
  {
    staggerDelay = 55,
    duration     = 500,
    ease         = 'outExpo',
    y            = 18,
    threshold    = 0.05,
    rootMargin   = '0px 0px -40px 0px',
  }: {
    staggerDelay?: number;
    duration?:     number;
    ease?:         string;
    y?:            number;
    threshold?:    number;
    rootMargin?:   string;
  } = {},
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          observer.unobserve(container);

          const children = Array.from(container.querySelectorAll<HTMLElement>(selector));
          if (children.length === 0) return;

          // Anime.js v4 stagger
          import('animejs').then(({ animate, stagger }) => {
            animate(children, {
              opacity : [0, 1],
              y       : [y, 0],
              duration,
              ease,
              delay   : stagger(staggerDelay),
            });
          });
        });
      },
      { threshold, rootMargin },
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, []); // eslint-disable-line

  return ref;
}
