import {seal} from './kasa.js';
import {github, checkGemini} from './github.js';
const $ = (s) => document.querySelector(s);
const KEYS = [
  ['Seslendirme', [['GEMINI_API_KEY', 'Gemini API anahtarı', 'Anlatıcı sesini üretir. Kaydetmeden önce Google’da denenir.', 'https://aistudio.google.com/apikey']]],
  ['YouTube', [['YOUTUBE_CLIENT_ID', 'İstemci kimliği', 'Google Cloud’da oluşturulan OAuth istemcisi.', 'https://console.cloud.google.com/apis/credentials'], ['YOUTUBE_CLIENT_SECRET', 'İstemci gizli anahtarı', 'Aynı OAuth istemcisinin gizli anahtarı.'], ['YOUTUBE_REFRESH_TOKEN', 'Yenileme anahtarı', 'Kanala yükleme izni. Bu adımı birlikte yapacağız.']]],
  ['Claude API', [['ANTHROPIC_API_KEY', 'Claude API anahtarı', 'Şimdilik gerekmiyor. İleride metin ve sahne seçimini otomatikleştirir.', 'https://platform.claude.com/settings/keys']]],
];
const STATE = {'onay-bekliyor': ['Onay bekliyor', 'bekle'], duzeltme: ['Düzeltme istendi', 'bekle'], onaylandi: ['Onaylandı', 'var'], reddedildi: ['Reddedildi', ''], yayinda: ['Yayında', 'var']};
let data;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? (e.className = v) : k in e ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.filter((x) => x != null)); return e;
}
const link = (url, text) => /^https?:\/\//.test(url ?? '') ? el('a', {href: url, target: '_blank', rel: 'noopener noreferrer'}, text) : document.createTextNode(text);
const date = (d) => new Intl.DateTimeFormat('tr-TR', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul'}).format(new Date(d));
let timer;
function say(text, bad = false) { const b = $('#bildirim'); b.textContent = text; b.className = bad ? 'hata' : ''; clearTimeout(timer); timer = setTimeout(() => (b.textContent = ''), bad ? 9000 : 4000); }
let gh;
const forget = () => { gh = data = null; localStorage.removeItem('son-ifade'); sessionStorage.removeItem('son-ifade'); };
async function busy(button, job) { button.disabled = true; try { await job(); } catch (e) { say(e.message, true); if (e.status === 401) { forget(); login(); } } finally { button.disabled = false; } }
function login() { $('#panel').hidden = true; $('#giris').hidden = false; $('#parola').focus(); }

function player(v) {
  const box = el('div', {}), button = el('button', {onclick: () => busy(button, async () => { const src = URL.createObjectURL(await gh.video(v.dosya)); box.replaceChildren(el('video', {controls: true, playsInline: true, src})); })}, 'Videoyu yükle');
  box.append(button); return box;
}
function videos() {
  const list = [...data.videolar].reverse();
  if (!list.length) return [el('h2', {}, 'Videolar'), el('div', {class: 'bos'}, el('h3', {}, 'Henüz video yok'), el('p', {}, 'Hazırlanan videolar burada görünecek. İzleyip onaylayacak, düzeltme isteyecek veya reddedeceksin.'), data.anahtarlar.GEMINI_API_KEY ? null : el('p', {}, 'İlk adım: ', el('a', {href: '#anahtarlar'}, 'Gemini anahtarını ekle'), '.'))];
  return [el('h2', {}, 'Videolar'), ...list.map((v) => {
    const [label, cls] = STATE[v.durum] ?? [v.durum, ''], note = el('textarea', {rows: 2, id: `not-${v.id}`, value: v.not ?? ''});
    const act = (text, karar, c = '') => el('button', {class: c, onclick: (e) => busy(e.target, async () => { data.videolar = await gh.decide(v.id, karar, note.value.trim()); say('Kararın kaydedildi'); draw(); })}, text);
    return el('article', {class: 'video'}, v.dosya ? player(v) : el('p', {class: 'soluk'}, 'Video dosyası hazırlanıyor'),
      el('div', {}, el('div', {class: 'bas'}, el('h3', {}, v.baslik), el('span', {class: `durum ${cls}`}, label)), v.aciklama ? el('p', {}, v.aciklama) : null,
        v.kaynaklar?.length ? el('details', {}, el('summary', {}, `Kaynaklar (${v.kaynaklar.length})`), el('ul', {}, ...v.kaynaklar.map((k) => el('li', {}, link(k.url, k.ad))))) : null,
        ...(v.durum === 'yayinda' ? [] : [el('label', {htmlFor: `not-${v.id}`}, 'Düzeltme notu'), note, el('div', {class: 'eylem'}, act('Onayla', 'onayla', 'ana'), act('Düzeltme iste', 'duzelt'), act('Reddet', 'reddet'))])));
  })];
}
function keys() {
  const row = ([name, title, info, url]) => {
    const at = data.anahtarlar[name], input = el('input', {type: 'password', autocomplete: 'off', spellcheck: false, required: true, placeholder: at ? 'Değiştirmek için yenisini yapıştır' : 'Anahtarı yapıştır', 'aria-label': title});
    const button = el('button', {class: at ? '' : 'ana'}, at ? 'Değiştir' : 'Kaydet');
    return el('div', {class: 'satir'}, el('div', {class: 'bas'}, el('h3', {}, title), el('span', {class: `durum ${at ? 'var' : ''}`}, at ? `Ekli, ${date(at)}` : 'Eklenmedi')), el('p', {class: 'soluk'}, info, ' ', url ? link(url, 'Buradan alınır') : null),
      el('form', {class: 'ekle', onsubmit: (e) => { e.preventDefault(); busy(button, async () => { const value = input.value.trim();
          if (value.length < 10 || /\s/.test(value)) throw new Error('Anahtar eksik veya hatalı görünüyor. Baştan kopyalayıp dene.');
          const checked = name !== 'GEMINI_API_KEY' || (await checkGemini(value));
          await gh.setSecret(name, (key) => seal(value, key)); input.value = ''; data.anahtarlar[name] = new Date().toISOString();
          say(checked ? `${title} kaydedildi` : 'Kaydedildi, ama Google’da denenemedi'); draw(); }); }}, input, button));
  };
  return [el('h2', {}, 'Anahtarlar'), el('p', {class: 'soluk'}, 'Yazdığın anahtar tarayıcında şifrelenip GitHub kasasına gönderilir. Panelde saklanmaz ve sonradan görüntülenemez.'),
    ...KEYS.map(([group, list]) => el('section', {class: 'bolum'}, el('h3', {class: 'soluk'}, group), ...list.map(row))),
    el('section', {class: 'bolum'}, el('h3', {class: 'soluk'}, 'Instagram ve TikTok'), el('p', {}, 'Yayın yöntemi seçilince bağlantı alanları buraya eklenecek.'))];
}
function settings() {
  const a = data.ayarlar, time = el('input', {type: 'time', id: 'saat', required: true, value: a.yayinSaati}), gap = el('select', {id: 'aralik'}, ...[[1, 'Her gün'], [2, 'İki günde bir'], [3, 'Üç günde bir'], [7, 'Haftada bir']].map(([v, t]) => el('option', {value: v, selected: v === a.gunAraligi}, t))), auto = el('input', {type: 'checkbox', checked: a.otomatikYayin}), button = el('button', {class: 'ana'}, 'Ayarları kaydet');
  return [el('h2', {}, 'Ayarlar'), el('p', {class: 'soluk'}, 'Bu tercihler şimdi kaydedilir, yayın sistemi kurulduğunda geçerli olur.'),
    el('form', {class: 'dar', onsubmit: (e) => { e.preventDefault(); busy(button, async () => { data.ayarlar = await gh.settings({yayinSaati: time.value, gunAraligi: Number(gap.value), otomatikYayin: auto.checked}); say('Ayarlar kaydedildi'); }); }}, el('label', {htmlFor: 'saat'}, 'Yayın saati (Türkiye)'), time, el('label', {htmlFor: 'aralik'}, 'Yayın sıklığı'), gap, el('label', {class: 'onay'}, auto, 'Onayımı beklemeden yayınla'), el('p', {class: 'soluk'}, 'Kapalıyken yalnız onayladığın videolar yayınlanır.'), button)];
}
const PAGES = {videolar: videos, anahtarlar: keys, ayarlar: settings};
function draw() {
  if (!data) return; const page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'videolar';
  for (const a of document.querySelectorAll('nav a')) a.hash === `#${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('#icerik').replaceChildren(...PAGES[page]());
}
async function start(token) {
  gh = github(token); data = await gh.load(Object.values(KEYS).flatMap(([, list]) => list.map(([name]) => name)));
  $('#giris').hidden = true; $('#panel').hidden = false; draw();
}
$('#giris-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const m = $('.mesaj'), b = $('#giris-form button'), token = $('#parola').value.trim(); m.textContent = ''; b.disabled = true;
  try { await start(token); ($('#hatirla').checked ? localStorage : sessionStorage).setItem('son-ifade', token); $('#parola').value = ''; }
  catch (x) { m.textContent = x.message; } finally { b.disabled = false; }
});
$('#cikis').addEventListener('click', () => { forget(); $('#icerik').replaceChildren(); login(); });
addEventListener('hashchange', draw);
const saved = localStorage.getItem('son-ifade') ?? sessionStorage.getItem('son-ifade');
saved ? start(saved).catch((e) => { if (e.status === 401) forget(); login(); $('.mesaj').textContent = e.message; }) : login();
