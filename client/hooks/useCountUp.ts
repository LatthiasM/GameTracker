import { useEffect, useState, useRef } from 'react';

/**
 * Anime le passage d'une valeur de 0 → target avec RAF.
 * Démarre seulement quand `enabled` devient true (utile avec IntersectionObserver).
 *
 * @param target   Valeur finale
 * @param duration Durée en ms (défaut 1 500)
 * @param delay    Délai avant démarrage en ms (défaut 0)
 * @param enabled  Démarre l'animation seulement si true
 * @param format   Formatteur personnalisé (optionnel)
 */
export function useCountUp(
  target: number,
  {
    duration = 1500,
    delay    = 0,
    enabled  = true,
    format,
  }: {
    duration?: number;
    delay?:    number;
    enabled?:  boolean;
    format?:   (n: number) => string;
  } = {},
) {
  const defaultFormat = (n: number) => Math.round(n).toLocaleString('fr-FR');
  const fmt = format ?? defaultFormat;

  const [display, setDisplay] = useState(fmt(0));
  const started = useRef(false);

  useEffect(() => {
    // Réinitialise si target change (ex: rechargement de données)
    started.current = false;
    setDisplay(fmt(0));
  }, [target]); // eslint-disable-line

  useEffect(() => {
    if (!enabled || started.current) return;
    if (target === 0) { setDisplay(fmt(0)); return; }
    started.current = true;

    let rafId: number;
    let startTime: number | null = null;
    const startValue = 0;

    // Easing outExpo maison — même courbe qu'anime.js
    const outExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

    const tick = (timestamp: number) => {
      if (!startTime) startTime = timestamp + delay;
      const elapsed = Math.max(0, timestamp - startTime);
      const progress = Math.min(elapsed / duration, 1);
      const eased = outExpo(progress);
      const current = startValue + (target - startValue) * eased;

      setDisplay(fmt(current));

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration, delay, enabled]); // eslint-disable-line

  return display;
}
