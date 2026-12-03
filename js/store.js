// =====================================================================
// Almacenamiento local en IndexedDB.
//  - 'pendientes': encuestas terminadas que aún no suben al servidor.
//  - 'practica':   en MODO PRÁCTICA, todas las encuestas (no se suben).
//  - 'enviadas':   bitácora mínima de lo ya enviado (sin respuestas ni voto).
// =====================================================================
const DB_NAME = 'encuesta_nl_2027';
const DB_VER = 1;
let _db;

function abrir() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, DB_VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      for (const s of ['pendientes', 'practica', 'enviadas']) {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      }
    };
    rq.onsuccess = () => { _db = rq.result; res(_db); };
    rq.onerror = () => rej(rq.error);
  });
}

async function tx(store, modo, fn) {
  const db = await abrir();
  return new Promise((res, rej) => {
    const t = db.transaction(store, modo);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const guardar = (store, obj) => tx(store, 'readwrite', (s) => { s.put(obj); });
export const borrar = (store, id) => tx(store, 'readwrite', (s) => { s.delete(id); });
export const todos = (store) => tx(store, 'readonly', (s) => req(s.getAll()));
export const contar = (store) => tx(store, 'readonly', (s) => req(s.count()));
export const vaciar = (store) => tx(store, 'readwrite', (s) => { s.clear(); });

// Pide al navegador que no borre estos datos aunque falte espacio.
export async function pedirPersistencia() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (_) { /* */ }
  return false;
}

// ---------- Preferencias simples ----------
export const pref = {
  get: (k, d = null) => { try { const v = localStorage.getItem(`enl27_${k}`); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set: (k, v) => localStorage.setItem(`enl27_${k}`, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(`enl27_${k}`),
};

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }));
