'use client';

import { useEffect } from 'react';

/**
 * Empêche les conteneurs .tile-row de "voler" le scroll vertical de la page.
 * Quand la molette est utilisée de manière verticale au-dessus d'un .tile-row,
 * l'événement est redirigé vers window.scrollBy au lieu de faire défiler
 * horizontalement le conteneur.
 *
 * Utilise un MutationObserver pour s'appliquer aussi aux .tile-row ajoutés
 * dynamiquement (sections lazy-loaded).
 */
export default function GlobalScrollFix() {
  useEffect(() => {
    const attached = new WeakSet<Element>();

    const attachToRow = (row: HTMLElement) => {
      if (attached.has(row)) return;
      attached.add(row);

      row.addEventListener(
        'wheel',
        (e: WheelEvent) => {
          // Seuil : deltaY doit être nettement plus grand que deltaX
          const isVertical = Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.5;
          if (!isVertical) return; // laisse le scroll horizontal se faire normalement

          e.preventDefault(); // stoppe le scroll horizontal du conteneur
          window.scrollBy({ top: e.deltaY, behavior: 'instant' as ScrollBehavior });
        },
        { passive: false },
      );
    };

    const applyToAll = () => {
      document.querySelectorAll<HTMLElement>('.tile-row').forEach(attachToRow);
    };

    // Application initiale
    applyToAll();

    // Watch DOM pour les éléments ajoutés dynamiquement
    const observer = new MutationObserver(applyToAll);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  return null;
}
