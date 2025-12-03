// client/src/app/page.tsx
'use client'; // Important pour utiliser useEffect (c'est du React côté client)

import { useState, useEffect } from 'react';

export default function Home() {
  const [users, setUsers] = useState([]);

  // Cette fonction se lance au chargement de la page
  useEffect(() => {
    // On appelle notre Backend
    fetch('http://localhost:3000/users')
      .then((res) => res.json())
      .then((data) => {
        console.log("Données reçues :", data);
        setUsers(data);
      });
  }, []);

  return (
    <div className="p-10 font-sans">
      <h1 className="text-4xl font-bold text-blue-600 mb-8">
        GameLife Companion 🎮
      </h1>

      <div className="border p-6 rounded-lg shadow-lg bg-gray-50 max-w-md">
        <h2 className="text-2xl font-semibold mb-4">Liste des Joueurs (DB)</h2>
        
        {users.length === 0 ? (
          <p className="text-gray-500">Chargement ou aucun joueur...</p>
        ) : (
          <ul className="space-y-2">
            {users.map((user: any) => (
              <li key={user.id} className="p-3 bg-white border rounded flex justify-between">
                <span className="font-bold">{user.username}</span>
                <span className="text-gray-500 text-sm">{user.email}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}