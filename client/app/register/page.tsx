'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { authApi, saveAuth } from '@/lib/api';

const FEATURES = [
  { icon: '📚', text: 'Organise ta bibliothèque par statut' },
  { icon: '⭐', text: 'Note et rédige tes reviews' },
  { icon: '🔥', text: 'Découvre les tendances et nouveautés' },
  { icon: '👥', text: 'Partage ton profil public' },
];

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authApi.register(email, username, password);
      saveAuth(data.access_token, data.user);
      router.push('/');
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création du compte');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-57px)] flex">
      {/* ── Panneau gauche — branding ── */}
      <div className="hidden lg:flex flex-col justify-center flex-1 px-16 bg-slate-900 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/4 -left-20 w-96 h-96 rounded-full blur-3xl opacity-10"
            style={{ background: 'radial-gradient(circle, #7c3aed, transparent)' }} />
          <div className="absolute bottom-1/4 right-0 w-64 h-64 rounded-full blur-3xl opacity-8"
            style={{ background: 'radial-gradient(circle, #06b6d4, transparent)' }} />
        </div>

        <div className="relative z-10 max-w-sm">
          <div className="flex items-center gap-3 mb-8">
            <span className="w-10 h-10 flex items-center justify-center rounded-xl border"
              style={{ background: 'rgba(124,58,237,0.15)', borderColor: 'rgba(124,58,237,0.3)', boxShadow: '0 0 20px rgba(124,58,237,0.25)' }}>
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 text-violet-400" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="6" width="20" height="12" rx="5"/>
                <path d="M7 12h4M9 10v4"/>
                <circle cx="16" cy="11" r=".8" fill="currentColor" stroke="none"/>
                <circle cx="15" cy="13.5" r=".8" fill="currentColor" stroke="none"/>
              </svg>
            </span>
            <span className="text-xl font-bold tracking-tight">
              <span className="bg-gradient-to-r from-violet-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent">GAME</span>
              <span className="text-white">TRACKER</span>
            </span>
          </div>

          <h2 className="text-4xl font-extrabold text-white leading-tight mb-3">
            Rejoins la<br />
            <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">communauté</span>
          </h2>
          <p className="text-gray-400 mb-10 leading-relaxed">
            Crée ton compte gratuitement et commence à suivre tes jeux en quelques secondes.
          </p>

          <ul className="flex flex-col gap-4">
            {FEATURES.map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-gray-300">
                <span className="text-xl">{f.icon}</span>
                <span className="text-sm">{f.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* ── Séparateur ── */}
      <div className="hidden lg:block w-px bg-slate-700/60" />

      {/* ── Panneau droite — formulaire ── */}
      <div className="flex flex-col justify-center items-center flex-1 px-6 bg-slate-900">
        <div className="w-full max-w-md">
          <h1 className="text-3xl font-bold text-white text-center mb-2">Créer un compte</h1>
          <p className="text-gray-400 text-center mb-8">
            Déjà un compte ?{' '}
            <Link href="/login" className="text-blue-400 hover:underline">
              Se connecter
            </Link>
          </p>

          <form onSubmit={handleSubmit} className="bg-slate-800 rounded-xl p-6 flex flex-col gap-4 border border-slate-700">
            {error && (
              <div className="bg-red-900/50 border border-red-500 text-red-300 rounded-lg px-4 py-3 text-sm">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-sm text-gray-400">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500"
                placeholder="ton@email.com"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm text-gray-400">Nom d&apos;utilisateur</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500"
                placeholder="tonpseudo"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm text-gray-400">Mot de passe</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-lg transition-colors mt-2"
            >
              {loading ? 'Création...' : 'Créer mon compte'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
