'use client';

import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { notificationsApi, getToken } from '@/lib/api';

// ─────────────────────────────────────────────────────────────────────────────

export type ToastType = 'LEVEL_UP' | 'BADGE_EARNED' | 'NEW_FOLLOWER' | 'REVIEW_LIKED' | 'info' | 'success' | 'error';

export interface Toast {
  id: string;
  type: ToastType;
  payload: Record<string, any>;
  exiting?: boolean;
}

interface ToastCtx {
  push: (type: ToastType, payload: Record<string, any>) => void;
}

const ToastContext = createContext<ToastCtx>({ push: () => {} });
export const useToast = () => useContext(ToastContext);

// ─── Rendu d'un toast selon son type ─────────────────────────────────────────

function ToastCard({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const { type, payload } = toast;

  const content = () => {
    if (type === 'LEVEL_UP') return (
      <>
        <span className="text-2xl leading-none">⬆️</span>
        <div>
          <p className="font-bold text-white text-sm">Niveau {payload.level} atteint !</p>
          <p className="text-xs text-gray-400">Continue comme ça, tu progresses vite 🔥</p>
        </div>
      </>
    );
    if (type === 'BADGE_EARNED') return (
      <>
        <span className="text-2xl leading-none">{payload.icon ?? '🏅'}</span>
        <div>
          <p className="font-bold text-white text-sm">Badge débloqué !</p>
          <p className="text-xs text-violet-300 font-medium">{payload.label}</p>
        </div>
      </>
    );
    if (type === 'REVIEW_LIKED') return (
      <>
        {payload.likerAvatarUrl ? (
          <img src={payload.likerAvatarUrl} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
        ) : (
          <span className="text-2xl leading-none">♥</span>
        )}
        <div>
          <p className="font-bold text-white text-sm">
            {payload.likerDisplayName ?? payload.likerUsername} a liké ta review !
          </p>
          <p className="text-xs text-gray-400">{payload.gameTitle}</p>
        </div>
      </>
    );
    if (type === 'NEW_FOLLOWER') return (
      <>
        {payload.avatarUrl ? (
          <img src={payload.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
        ) : (
          <span className="text-2xl leading-none">👤</span>
        )}
        <div>
          <p className="font-bold text-white text-sm">{payload.displayName ?? payload.username} te suit !</p>
          <p className="text-xs text-gray-400">@{payload.username}</p>
        </div>
      </>
    );
    if (type === 'error') return (
      <>
        <span className="text-2xl leading-none">❌</span>
        <div><p className="font-bold text-white text-sm">{payload.message ?? 'Erreur'}</p></div>
      </>
    );
    return (
      <>
        <span className="text-2xl leading-none">{payload.icon ?? 'ℹ️'}</span>
        <div><p className="font-bold text-white text-sm">{payload.message}</p></div>
      </>
    );
  };

  const borderColor =
    type === 'LEVEL_UP'     ? '#f59e0b' :
    type === 'BADGE_EARNED' ? '#8b5cf6' :
    type === 'NEW_FOLLOWER' ? '#3b82f6' :
    type === 'REVIEW_LIKED' ? '#ec4899' :
    type === 'error'        ? '#ef4444' : '#22c55e';

  return (
    <div
      className={`flex items-center gap-3 bg-slate-800 border rounded-xl px-4 py-3 shadow-2xl min-w-[260px] max-w-[340px] transition-all duration-300 ${
        toast.exiting ? 'opacity-0 translate-x-4' : 'opacity-100 translate-x-0'
      }`}
      style={{ borderColor, boxShadow: `0 0 20px ${borderColor}33` }}>
      {content()}
      <button
        onClick={onClose}
        className="ml-auto text-gray-600 hover:text-gray-400 flex-shrink-0 text-lg leading-none">
        ×
      </button>
    </div>
  );
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const push = useCallback((type: ToastType, payload: Record<string, any>) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((prev) => [...prev, { id, type, payload }]);

    // Auto-dismiss après 5 s avec animation de sortie
    setTimeout(() => {
      setToasts((prev) => prev.map((t) => t.id === id ? { ...t, exiting: true } : t));
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
    }, 5000);
  }, []);

  const close = useCallback((id: string) => {
    setToasts((prev) => prev.map((t) => t.id === id ? { ...t, exiting: true } : t));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
  }, []);

  // ── Polling notifications serveur toutes les 15 s si connecté ──────────────
  useEffect(() => {
    const poll = async () => {
      if (!getToken()) return;
      try {
        const notifs = await notificationsApi.getUnread();
        if (!notifs.length) return;

        // Affiche chaque notification comme toast
        for (const n of notifs) {
          push(n.type as ToastType, n.payload);
        }
        // Marque comme lues
        await notificationsApi.markRead(notifs.map((n) => n.id));
      } catch {}
    };

    // Premier poll après 3s (laisse le temps à la page de charger)
    const init = setTimeout(poll, 3000);
    pollingRef.current = setInterval(poll, 15000);

    return () => {
      clearTimeout(init);
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [push]);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      {/* Zone de toasts — coin bas-droite */}
      <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto">
            <ToastCard toast={t} onClose={() => close(t.id)} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
