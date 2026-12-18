// Exportação do C.R.I.S. para o Arquivo Paranormal.
// Como usar: abra https://crisordemparanormal.com logado, aperte F12, vá em "Console",
// cole este script inteiro e aperte Enter. Um arquivo .json será baixado.
// O script só LÊ dados, usando o seu próprio login, e não envia nada para outro lugar.
(async () => {
  const PROJECT = "cris-ordem-paranormal";
  const API_KEY = "AIzaSyADXkE6U5j_hlSRxK3nfqyylmPXgUeGWsQ";
  const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
  const log = (...a) => console.log("%c[Exportação C.R.I.S.]", "color:#34d399;font-weight:bold", ...a);
  const fail = (msg) => {
    console.error("[Exportação C.R.I.S.]", msg);
    alert(`Exportação do C.R.I.S.: ${msg}`);
  };

  if (!/(^|\.)crisordemparanormal\.com$/.test(location.hostname)) return fail("abra crisordemparanormal.com e rode o script lá.");

  // 1. Sessão do Firebase salva pelo próprio site (IndexedDB ou localStorage).
  const fromIndexedDb = () =>
    new Promise((resolve) => {
      const req = indexedDB.open("firebaseLocalStorageDb");
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("firebaseLocalStorage")) return resolve(null);
        const all = db.transaction("firebaseLocalStorage", "readonly").objectStore("firebaseLocalStorage").getAll();
        all.onerror = () => resolve(null);
        all.onsuccess = () => resolve((all.result || []).map((r) => r && r.value).find((v) => v && v.uid && v.stsTokenManager) || null);
      };
    });
  const fromLocalStorage = () => {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("firebase:authUser:")) {
        try {
          const v = JSON.parse(localStorage.getItem(k));
          if (v && v.uid && v.stsTokenManager) return v;
        } catch {}
      }
    return null;
  };
  const user = (await fromIndexedDb()) || fromLocalStorage();
  if (!user) return fail("não encontrei o seu login. Entre na sua conta do C.R.I.S. e rode o script de novo.");

  let token = user.stsTokenManager.accessToken;
  try {
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: user.stsTokenManager.refreshToken }),
    });
    if (res.ok) token = (await res.json()).id_token || token;
  } catch {}

  // 2. Leitura do Firestore (API REST) com o seu token.
  const decode = (v) => {
    if (!v || typeof v !== "object") return null;
    if ("stringValue" in v) return v.stringValue;
    if ("integerValue" in v) return Number(v.integerValue);
    if ("doubleValue" in v) return Number(v.doubleValue);
    if ("booleanValue" in v) return v.booleanValue;
    if ("nullValue" in v) return null;
    if ("timestampValue" in v) return v.timestampValue;
    if ("referenceValue" in v) return v.referenceValue;
    if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
    if ("mapValue" in v) return decodeFields(v.mapValue.fields);
    return null;
  };
  const decodeFields = (fields) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, decode(v)]));
  const decodeDoc = (doc) => ({ id: doc.name.split("/").pop(), ...decodeFields(doc.fields) });
  const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

  const getDoc = async (path) => {
    const res = await fetch(`${BASE}/${path}`, { headers: headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return decodeDoc(await res.json());
  };
  const query = async (collectionId, field, value) => {
    const res = await fetch(`${BASE}:runQuery`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } },
        },
      }),
    });
    if (!res.ok) throw new Error(`${collectionId}: HTTP ${res.status}`);
    return (await res.json()).filter((r) => r.document).map((r) => decodeDoc(r.document));
  };

  try {
    log("Lendo a sua conta…");
    const me = await getDoc(`users/${user.uid}`);
    const campaignIds = [...new Set((me && me.campaignsId) || [])];
    const mine = await query("characters", "uid", user.uid);
    log(`${campaignIds.length} campanha(s) e ${mine.length} ficha(s) suas encontradas.`);

    const campaigns = [];
    for (const id of campaignIds) {
      const campaign = await getDoc(`campaigns/${id}`);
      if (!campaign) continue;
      let characters;
      let accessNote = "";
      try {
        characters = await query("characters", "campaignDocId", id);
      } catch {
        // Sem permissão para ver todas (ex.: você é jogador): fica só com as suas.
        characters = mine.filter((c) => c.campaignDocId === id);
        accessNote = "só as suas fichas";
      }
      if (campaign.uid !== user.uid) accessNote = accessNote || "você é jogador nesta campanha";
      log(`• ${campaign.name || "(sem nome)"}: ${characters.length} ficha(s)`);
      campaigns.push({ ...campaign, accessNote, characters });
    }

    const exported = new Set(campaigns.flatMap((c) => c.characters.map((x) => x.id)));
    const ownCharacters = mine.filter((c) => !exported.has(c.id));

    const data = { source: "cris", version: 1, exportedAt: new Date().toISOString(), campaigns, ownCharacters };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cris-exportacao-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    log("Pronto! Arquivo baixado. Agora importe-o no Arquivo Paranormal em Campanhas → Importar do C.R.I.S.");
  } catch (e) {
    fail(`não foi possível ler os dados (${e.message}). Recarregue a página do C.R.I.S., confira se está logado e tente de novo.`);
  }
})();
