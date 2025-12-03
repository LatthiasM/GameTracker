'use client';

import { useState } from 'react';

export default function Home() {
  const [query, setQuery] = useState('');
  const [games, setGames] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const searchGames = async (e: any) => {
    e.preventDefault();
    if (!query) return;

    setLoading(true);
    setGames([]); 

    try {
      const res = await fetch(`http://localhost:3000/games/search?query=${query}`);
      const data = await res.json();
      console.log("Jeux reçus:", data);
      setGames(data);
    } catch (error) {
      console.error("Erreur:", error);
      alert("Erreur serveur (Vérifiez le port 3000)");
    } finally {
      setLoading(false);
    }
  };

  const addGameToLibrary = async (game: any) => {
    // ⚠️ REMPLACE PAR TON UUID
    const MY_USER_ID = "00000000-0000-0000-0000-000000000000"; 

    try {
      const res = await fetch('http://localhost:3000/games/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: MY_USER_ID, game: game })
      });
      if (res.ok) alert(`Succès : ${game.name} ajouté !`);
      else alert("Erreur : Déjà dans la collection ?");
    } catch (error) { console.error(error); }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white p-8 font-sans">
      <header className="max-w-6xl mx-auto mb-12 text-center">
        <h1 className="text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-600 mb-4">
          GameLife Companion 🎮
        </h1>
        <p className="text-gray-400 text-lg">Recherchez, ajoutez et gérez votre collection.</p>
      </header>

      <div className="max-w-xl mx-auto mb-12">
        <form onSubmit={searchGames} className="flex gap-2">
          <input type="text" placeholder="Ex: Zelda, Mario..." className="flex-1 p-4 rounded-lg bg-slate-800 border border-slate-700 focus:outline-none focus:border-blue-500 transition-colors text-white placeholder-gray-500" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" disabled={loading} className="px-8 py-4 bg-blue-600 hover:bg-blue-700 rounded-lg font-bold transition-colors disabled:opacity-50">{loading ? '...' : 'Chercher'}</button>
        </form>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
        {games.map((game) => (
          <div key={game.id} className="bg-slate-800 rounded-xl overflow-hidden hover:scale-105 transition-transform shadow-lg border border-slate-700 flex flex-col h-full">
            <div className="aspect-[3/4] relative bg-slate-950">
              {game.coverUrl ? (
                <img src={game.coverUrl.startsWith('http') ? game.coverUrl : `https:${game.coverUrl}`} alt={game.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-600 text-4xl">👾</div>
              )}
            </div>

            <div className="p-4 flex flex-col flex-1 justify-between">
              <div>
                {/* --- LOGIQUE D'AFFICHAGE DES BADGES --- */}
                <div className="flex flex-wrap gap-1 mb-2 min-h-[20px]">
                  {/* Badge Main Game (Cat 0) */}
                  {game.category === 0 && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full text-white bg-blue-600 border border-blue-500 shadow-sm">
                      Main Game
                    </span>
                  )}
                  {/* Badge Remake (Cat 8) */}
                  {game.category === 8 && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full text-white bg-orange-500 border border-orange-400 shadow-sm">
                      Remake
                    </span>
                  )}
                  {/* Badge Remaster (Cat 9) */}
                  {game.category === 9 && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full text-white bg-purple-500 border border-purple-400 shadow-sm">
                      Remaster
                    </span>
                  )}
                  {/* Fallback : Si pas de catégorie mais passé le filtre */}
                  {(game.category === undefined || game.category === null) && (
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full text-gray-400 border border-gray-600">
                      Jeu
                    </span>
                  )}
                </div>
                {/* -------------------------------------- */}
                
                <h3 className="font-bold text-sm leading-tight mb-1" title={game.name}>{game.name}</h3>
                <p className="text-[10px] text-gray-500 truncate">{game.platforms || "Multi"}</p>
              </div>

              <div className="flex justify-between items-center mt-4 pt-3 border-t border-slate-700">
                <span className="text-xs text-blue-300 font-mono font-bold">{game.releaseYear || '????'}</span>
                <button className="text-xs bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 rounded text-white transition-colors font-medium" onClick={() => addGameToLibrary(game)}>+ Ajouter</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}