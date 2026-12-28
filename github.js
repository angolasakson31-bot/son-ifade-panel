// Panelin GitHub ile konuşan kısmı. Tarayıcıda çalışır, arada sunucu yoktur.
const REPO = 'angolasakson31-bot/son-ifade', BRANCH = 'claude/serene-edison-7fdvxc', PREVIEW = 'onizleme';
const VIDEOS = 'icerik/videolar.json', SETTINGS = 'icerik/ayarlar.json';
const DECISIONS = {onayla: 'onaylandi', duzelt: 'duzeltme', reddet: 'reddedildi'};
const fail = (status, message) => Object.assign(new Error(message), {status});
const decode = (b64) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
const encode = (o) => btoa(Array.from(new TextEncoder().encode(JSON.stringify(o, null, 2) + '\n'), (b) => String.fromCharCode(b)).join(''));

export function github(token) {
  async function call(path, method = 'GET', body, accept = 'application/vnd.github+json') {
    let r;
    try { r = await fetch(`https://api.github.com/repos/${REPO}${path}`, {method, cache: 'no-store', headers: {authorization: `Bearer ${token}`, accept, 'x-github-api-version': '2022-11-28'}, body: body && JSON.stringify(body)}); }
    catch { throw fail(0, 'GitHub’a ulaşılamadı. İnternetini kontrol edip tekrar dene.'); }
    if (r.status === 401) throw fail(401, 'GitHub erişim anahtarı geçersiz veya süresi dolmuş.');
    if (r.status === 403) throw fail(403, 'Erişim anahtarının izni eksik. Contents ve Secrets için “Read and write” gerekli.');
    if (r.status === 404) throw fail(404, 'Bulunamadı. Erişim anahtarında son-ifade reposunun seçili olduğunu kontrol et.');
    if (!r.ok) throw fail(r.status, 'GitHub isteği tamamlayamadı. Biraz sonra tekrar dene.');
    return r;
  }
  const read = async (path) => { const f = await (await call(`/contents/${path}?ref=${encodeURIComponent(BRANCH)}`)).json(); return {sha: f.sha, data: decode(f.content)}; };
  async function update(path, message, change) {
    for (let i = 0; ; i++) {
      const {sha, data} = await read(path), next = change(data);
      try { await call(`/contents/${path}`, 'PUT', {message, branch: BRANCH, sha, content: encode(next)}); return next; }
      catch (e) { if (e.status !== 409 || i >= 3) throw e; }
    }
  }
  return {
    async load(names) {
      const [videos, settings, list] = await Promise.all([read(VIDEOS), read(SETTINGS), call('/actions/secrets?per_page=100').then((r) => r.json())]);
      const at = new Map(list.secrets.map((s) => [s.name, s.updated_at]));
      return {videolar: videos.data, ayarlar: settings.data, anahtarlar: Object.fromEntries(names.map((n) => [n, at.get(n) ?? null]))};
    },
    async setSecret(name, seal) { const {key, key_id} = await (await call('/actions/secrets/public-key')).json(); await call(`/actions/secrets/${name}`, 'PUT', {key_id, encrypted_value: seal(key)}); },
    settings: (next) => update(SETTINGS, 'Panel: ayarlar güncellendi', () => next),
    decide(id, karar, not) {
      if (karar === 'duzelt' && !not) throw new Error('Neyin düzeltileceğini yaz');
      return update(VIDEOS, `Panel: ${id} ${DECISIONS[karar]}`, (list) => {
        const v = list.find((x) => x.id === id);
        if (!v || v.durum === 'yayinda') throw new Error('Bu video artık değiştirilemiyor. Sayfayı yenile.');
        Object.assign(v, {durum: DECISIONS[karar], not, kararTarihi: new Date().toISOString()}); return list;
      });
    },
    video: async (path) => new Blob([await (await call(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${PREVIEW}`, 'GET', undefined, 'application/vnd.github.raw+json')).blob()], {type: 'video/mp4'}),
  };
}

/** true: Google kabul etti, false: denenemedi. Reddedilirse hata verir. */
export async function checkGemini(key) {
  let r;
  try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {headers: {'x-goog-api-key': key}}); } catch { return false; }
  if ([400, 401, 403].includes(r.status)) throw new Error('Google bu anahtarı kabul etmedi. Kaydedilmedi.');
  return r.ok;
}
