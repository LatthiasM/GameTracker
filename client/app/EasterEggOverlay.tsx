'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { getUser, usersApi } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EggToast {
  id: number;
  icon: string;
  label: string;
  message: string;
  xp: number;
  color: string;
}

// ─── Konami sequence ─────────────────────────────────────────────────────────

const KONAMI_SEQ = [
  'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown',
  'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight',
  'b', 'a',
];

// ─── CSS keyframes injectées une seule fois ───────────────────────────────────

const STYLES = `
@keyframes egg-slide-in {
  from { transform: translateY(-120%); opacity: 0; }
  to   { transform: translateY(0);     opacity: 1; }
}
@keyframes egg-slide-out {
  from { transform: translateY(0);     opacity: 1; }
  to   { transform: translateY(-120%); opacity: 0; }
}
@keyframes egg-xp-bar {
  from { width: 0; }
  to   { width: 100%; }
}
@keyframes egg-star-pop {
  0%   { transform: scale(0) rotate(-15deg); opacity: 0; }
  60%  { transform: scale(1.25) rotate(5deg);  opacity: 1; }
  100% { transform: scale(1)    rotate(0deg);  opacity: 1; }
}
.egg-in  { animation: egg-slide-in  0.45s cubic-bezier(0.34,1.3,0.64,1) forwards; }
.egg-out { animation: egg-slide-out 0.35s ease-in forwards; }
.egg-icon-pop { animation: egg-star-pop 0.5s 0.1s cubic-bezier(0.34,1.3,0.64,1) both; }
`;

let styleInjected = false;
function injectStyles() {
  if (styleInjected || typeof document === 'undefined') return;
  const el = document.createElement('style');
  el.textContent = STYLES;
  document.head.appendChild(el);
  styleInjected = true;
}

// ─── Toast individual ─────────────────────────────────────────────────────────

function EggToastItem({
  toast,
  onDismiss,
}: {
  toast: EggToast;
  onDismiss: (id: number) => void;
}) {
  const [leaving, setLeaving] = useState(false);

  const dismiss = useCallback(() => {
    setLeaving(true);
    setTimeout(() => onDismiss(toast.id), 340);
  }, [toast.id, onDismiss]);

  // Auto-dismiss après 6 secondes
  useEffect(() => {
    const t = setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  }, [dismiss]);

  return (
    <div
      className={leaving ? 'egg-out' : 'egg-in'}
      style={{
        background: 'rgba(8,13,23,0.97)',
        border: `1px solid ${toast.color}60`,
        boxShadow: `0 0 32px ${toast.color}30, 0 8px 40px rgba(0,0,0,0.7)`,
        borderRadius: '16px',
        padding: '16px 20px',
        minWidth: '300px',
        maxWidth: '380px',
        position: 'relative',
        overflow: 'hidden',
        cursor: 'pointer',
      }}
      onClick={dismiss}
    >
      {/* Halo fond couleur */}
      <div style={{
        position: 'absolute', inset: 0, borderRadius: '16px',
        background: `radial-gradient(ellipse at top left, ${toast.color}12, transparent 60%)`,
        pointerEvents: 'none',
      }} />

      {/* Header badge secret */}
      <div style={{
        fontSize: '9px', fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase',
        color: toast.color, marginBottom: '10px', opacity: 0.9,
      }}>
        ✦ Succès secret débloqué
      </div>

      {/* Contenu */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
        {/* Icône */}
        <div
          className="egg-icon-pop"
          style={{
            fontSize: '32px', lineHeight: 1, flexShrink: 0,
            filter: `drop-shadow(0 0 12px ${toast.color}80)`,
          }}
        >
          {toast.icon}
        </div>

        {/* Texte */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span style={{ fontSize: '15px', fontWeight: 700, color: '#fff' }}>{toast.label}</span>
            <span style={{
              fontSize: '10px', fontWeight: 700, color: toast.color,
              background: `${toast.color}20`, borderRadius: '99px',
              padding: '2px 7px', border: `1px solid ${toast.color}40`,
            }}>
              +{toast.xp} XP
            </span>
          </div>
          <p style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.45, margin: 0 }}>
            {toast.message}
          </p>
        </div>
      </div>

      {/* Barre XP animée */}
      <div style={{ marginTop: '12px', height: '2px', background: `${toast.color}20`, borderRadius: '99px', overflow: 'hidden' }}>
        <div style={{
          height: '100%', background: toast.color, borderRadius: '99px',
          animation: 'egg-xp-bar 6s linear forwards',
        }} />
      </div>
    </div>
  );
}

// ─── Overlay global ───────────────────────────────────────────────────────────

let toastCounter = 0;

export default function EasterEggOverlay() {
  const [toasts, setToasts] = useState<EggToast[]>([]);
  const keysRef = useRef<string[]>([]);
  // Cooldown par code (évite spam) — Set de codes déjà tentés cette session
  const attemptedRef = useRef<Set<string>>(new Set());

  const triggerEgg = useCallback(async (code: string) => {
    const user = getUser();
    if (!user) return;

    // Évite le double-appel en session
    if (attemptedRef.current.has(code)) return;
    attemptedRef.current.add(code);

    try {
      const res = await usersApi.unlockEasterEgg(code);
      if (!res.unlocked || !res.badge) return;

      const toast: EggToast = {
        id:      ++toastCounter,
        icon:    res.badge.icon,
        label:   res.badge.label,
        message: res.badge.message,
        xp:      res.badge.xp,
        color:   res.badge.color,
      };

      setToasts((prev) => [...prev, toast]);

      // Confetti pour les gros easter eggs
      if (res.badge.xp >= 40) {
        import('canvas-confetti').then(({ default: confetti }) => {
          confetti({
            particleCount: 120,
            spread: 80,
            origin: { y: 0.15 },
            colors: [res.badge!.color, '#ffffff', '#a78bfa', '#06b6d4'],
          });
        }).catch(() => {});
      }
    } catch {
      // Silencieux — pas de compte connecté etc.
      attemptedRef.current.delete(code); // permettre retry si erreur réseau
    }
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ── Listener custom event (depuis la barre de recherche) ──────────────────
  useEffect(() => {
    injectStyles();
    const handler = (e: Event) => {
      const code = (e as CustomEvent<{ code: string }>).detail?.code;
      if (code) triggerEgg(code);
    };
    window.addEventListener('gt:easter-egg', handler);
    return () => window.removeEventListener('gt:easter-egg', handler);
  }, [triggerEgg]);

  // ── Listener Konami clavier (global) ──────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      keysRef.current = [...keysRef.current, e.key].slice(-KONAMI_SEQ.length);
      if (keysRef.current.join('|') === KONAMI_SEQ.join('|')) {
        window.dispatchEvent(new CustomEvent('gt:easter-egg', { detail: { code: '__konami__' } }));
        keysRef.current = []; // reset
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div style={{
      position: 'fixed', top: '72px', right: '16px',
      zIndex: 9999,
      display: 'flex', flexDirection: 'column', gap: '10px',
      pointerEvents: 'none',
    }}>
      {toasts.map((t) => (
        <div key={t.id} style={{ pointerEvents: 'auto' }}>
          <EggToastItem toast={t} onDismiss={dismissToast} />
        </div>
      ))}
    </div>
  );
}
