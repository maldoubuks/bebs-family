import React, { useState, useMemo } from 'react';
import bdd from './data/bdd_bebs_family.json';

const TMDB_KEY = '6774bdb74b5ab7f8c7106566902e9dcf';

export default function App() {
  const [items, setItems] = useState(bdd.items || []);
  const [myPlatforms, setMyPlatforms] = useState(bdd.myPlatforms || ['Netflix', 'Prime Video', 'Disney+', 'Canal+']);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('pas_vu');

  const filtered = useMemo(() => {
    return items
      .filter((i) => (status === 'ALL' ? true : i.statut === status))
      .filter((i) => i.titre.toLowerCase().includes(search.toLowerCase()));
  }, [items, search, status]);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2B2620] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="border-b border-[#E8DFD3] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-[#2B2620]">Bebs <span className="text-[#C85A32]">Family</span></h1>
            <p className="text-xs text-[#7A7167]">Le salon cinéma de Malo & Momo • bebs-cine-family.vercel.app</p>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un film ou une série..."
            className="rounded-xl border border-[#E8DFD3] bg-white px-3.5 py-2 text-xs w-64"
          />
        </header>

        <div className="flex gap-2">
          {['pas_vu', 'vu', 'ALL'].map((st) => (
            <button
              key={st}
              onClick={() => setStatus(st)}
              className={`px-4 py-2 rounded-xl text-xs font-bold ${status === st ? 'bg-[#C85A32] text-white' : 'bg-white border border-[#E8DFD3]'}`}
            >
              {st === 'pas_vu' ? 'À voir' : st === 'vu' ? 'Déjà vus' : 'Tout'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div key={item.id} className="rounded-2xl bg-white border border-[#E8DFD3] overflow-hidden shadow-xs">
              {item.posterUrl && <img src={item.posterUrl} alt={item.titre} className="h-52 w-full object-cover" />}
              <div className="p-4">
                <div className="text-[11px] font-bold text-[#7A7167]">{item.type} • {item.annee} • {item.duree}</div>
                <h2 className="text-base font-extrabold mt-0.5">{item.titre}</h2>
                <p className="text-xs text-[#5C544B] mt-2 line-clamp-3">{item.synopsis}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {(item.plateformes || []).map((p) => (
                    <span key={p} className="rounded bg-[#F5EFE6] px-2 py-0.5 text-[10px] font-bold">{p}</span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
