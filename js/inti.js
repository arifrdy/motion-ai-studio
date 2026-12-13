/* =====================================================================
   inti.js — Mesin kecepatan klien (pola gas-scale-turbo2):
   API (POST text/plain tanpa preflight, ulang otomatis untuk baca) · Data (SWR 30 dtk, dedupe,
   epoch tulis, batch per tik, prefetch, sessionStorage) · Sesi (token + boot tersimpan) · Router instan · UI.
   ===================================================================== */
var CFG = window.CONFIG || {};
var APP_VERSI = '1.0.1';
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function hashData(d) { var s = JSON.stringify(d) || '', h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; }

/* ---------- Drive URL ---------- */
var Drive = {
  thumb: function (id, w) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 480); },
  unduh: function (id) { return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id); },
  pratinjau: function (id) { return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview'; },
  lihat: function (id) { return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view'; }
};

/* ---------- Format ---------- */
var Fmt = {
  tgl: function (s) { if (!s) return '-'; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }); },
  relatif: function (s) {
    var d = new Date(String(s).replace(' ', 'T')), m = Math.round((Date.now() - d) / 60000);
    if (isNaN(m)) return ''; if (m < 1) return 'baru saja'; if (m < 60) return m + ' menit lalu'; if (m < 1440) return Math.round(m / 60) + ' jam lalu';
    return Math.round(m / 1440) + ' hari lalu';
  },
  durasi: function (ms) { ms = +ms || 0; if (!ms) return '-'; var d = Math.round(ms / 1000); if (d < 60) return d + ' dtk'; if (d < 3600) return Math.floor(d / 60) + 'm ' + (d % 60) + 's'; return (d / 3600).toFixed(1) + ' jam'; },
  detik: function (s) { s = Math.round(+s || 0); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
};

/* ---------- Bilah progres & toast ---------- */
var Muat = { n: 0, mulai: function () { this.n++; document.body.classList.add('memuat'); }, selesai: function () { this.n = Math.max(0, this.n - 1); if (!this.n) document.body.classList.remove('memuat'); } };
var UI = {
  toast: function (pesan, jenis) {
    var w = $('#toasts'), t = document.createElement('div');
    t.className = 'toast ' + (jenis || 'info'); t.setAttribute('role', 'status');
    t.innerHTML = ic(jenis === 'ok' ? 'sukses' : jenis === 'bad' ? 'awas' : jenis === 'warn' ? 'awas' : 'kilau') + '<span>' + esc(pesan) + '</span>';
    w.appendChild(t); setTimeout(function () { t.classList.add('pergi'); setTimeout(function () { t.remove(); }, 300); }, jenis === 'bad' ? 6000 : 3500);
  },
  panel: function (o) {
    var lapis = document.createElement('div'); lapis.className = 'lapis';
    lapis.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><div class="modal-k"><h3>' + esc(o.judul) + '</h3><button class="btn ikon" data-tutup aria-label="Tutup">' + ic('x') + '</button></div><div class="modal-i">' + o.isi + '</div>' + (o.kaki ? '<div class="modal-f">' + o.kaki + '</div>' : '') + '</div>';
    document.body.appendChild(lapis);
    var tutup = function () { lapis.remove(); document.removeEventListener('keydown', escKey); };
    var escKey = function (e) { if (e.key === 'Escape') tutup(); };
    lapis.addEventListener('click', function (e) { if (e.target === lapis || e.target.closest('[data-tutup]')) tutup(); });
    document.addEventListener('keydown', escKey);
    var f = lapis.querySelector('input,textarea,select'); if (f) setTimeout(function () { f.focus(); }, 30);
    return { el: lapis, tutup: tutup };
  },
  konfirmasi: function (html, o) {
    o = o || {};
    return new Promise(function (ok) {
      var p = UI.panel({ judul: o.judul || 'Konfirmasi', isi: '<p class="teks2">' + html + '</p>',
        kaki: '<button class="btn" data-t>Batal</button><button class="btn ' + (o.bahaya ? 'merah' : 'utama') + '" data-y>' + esc(o.ok || 'Ya') + '</button>' });
      p.el.querySelector('[data-t]').onclick = function () { p.tutup(); ok(false); };
      p.el.querySelector('[data-y]').onclick = function () { p.tutup(); ok(true); };
    });
  },
  sibuk: function (btn, fn) {
    var h = btn.innerHTML; btn.disabled = true; btn.classList.add('sibuk'); btn.innerHTML = ic('muat', 'putar') + '<span>' + (btn.dataset.sibuk || 'Memproses…') + '</span>';
    return Promise.resolve().then(fn).finally(function () { btn.disabled = false; btn.classList.remove('sibuk'); btn.innerHTML = h; });
  },
  salin: function (teks, label) {
    var ok = function () { UI.toast((label || 'Teks') + ' disalin', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(teks).then(ok, function () { prompt('Salin manual:', teks); });
    else prompt('Salin manual:', teks);
  }
};

/* ---------- Klien API ---------- */
var BACA = {};
function aksiBaca(daftar) { daftar.split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; }); }
aksiBaca('app.boot dash.data proj.get aset.list pengaturan.get rahasia.list ai.list ai.katalog');
function ApiError(code, message, fields) { this.code = code || 'SERVER'; this.message = message || 'Terjadi kesalahan.'; this.fields = fields || null; }
ApiError.prototype = Object.create(Error.prototype);

var API = {
  token: '', putus: false, lastMs: 0,
  panggil: function (action, payload, o) {
    o = o || {};
    var self = this, req = { action: action, token: this.token, payload: Object.assign({}, payload || {}) };
    if (o.sesudah) req.payload._sesudah = o.sesudah;
    if (!o.diam) Muat.mulai();
    return this._kirim(req, o, 0).then(function (res) {
      if (!o.diam) Muat.selesai();
      if (res.tokenBaru) { self.token = res.tokenBaru; Sesi.simpanToken(res.tokenBaru); }
      if (res.ms != null) self.lastMs = res.ms;
      if (!res.ok) {
        var er = res.error || {};
        if (er.code === 'AUTH_REQUIRED' && action !== 'auth.login') Sesi.berakhir(er.message);
        throw new ApiError(er.code, er.message, er.fields);
      }
      if (!BACA[action] && action !== 'batch') Data.setelahTulis(o.sesudah, res.sesudah);
      return o.lengkap ? res : res.data;
    }, function (err) {
      if (!o.diam) Muat.selesai();
      throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi gagal.');
    });
  },
  _kirim: function (req, o, coba) {
    var self = this, ctrl = window.AbortController ? new AbortController() : null;
    var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 330000);
    var bolehUlang = BACA[req.action] || req.action === 'batch';
    return fetch(CFG.GAS_API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },        // simple request: tanpa preflight CORS
      body: JSON.stringify(req), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { clearTimeout(batas); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('Respons server bukan JSON. Periksa URL /exec dan akses "Siapa saja".'); } })
      .then(function (res) {
        self.putus = false;
        if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) return jeda(800 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        return res;
      }, function (err) {
        clearTimeout(batas);
        if (bolehUlang && coba < 2) return jeda(700 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        self.putus = true;
        throw new ApiError('JARINGAN', err && err.name === 'AbortError' ? 'Server tidak merespons (batas waktu). Coba lagi.' : 'Tidak dapat terhubung ke server.');
      });
  },
  hangatkan: function (lingkup) {
    try { var k = 'warm_' + lingkup, t = +sessionStorage.getItem(k) || 0; if (Date.now() - t < 240000) return;
      sessionStorage.setItem(k, Date.now()); fetch(CFG.GAS_API_URL + '?w=' + lingkup, { mode: 'no-cors' }).catch(function () { }); } catch (e) { }
  }
};

/* ---------- Lapisan data: SWR + dedupe + epoch + batch + prefetch ---------- */
var Data = {
  c: {}, inflight: {}, epoch: 0, dipakai: {}, antre: null, SEGAR: 30000,
  kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },
  ambil: function (a, p, o) {
    o = o || {}; var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
    this.dipakai[k] = 1;
    if (e && !o.paksa && !e.tulis) {
      if (e.basi || Date.now() - e.t > segar) this._jaringan(a, p, k, true);
      return Promise.resolve(e.d);
    }
    return this._jaringan(a, p, k, false);
  },
  intip: function (a, p) { var e = this.c[this.kunci(a, p)]; return e ? e.d : null; },
  _jaringan: function (a, p, k, latar) {
    var self = this, ep = this.epoch, pr = this.inflight[k];
    if (!pr) {
      pr = this._antre(a, p, latar).then(function (d) {
        delete self.inflight[k];
        if (ep !== self.epoch && latar) return d;
        var lama = self.c[k], h = hashData(d);
        self.c[k] = { d: d, t: Date.now(), h: h };
        self.simpanSesi();
        if (latar && lama && lama.h !== h && self.dipakai[k]) Router.segarkanDiam();
        return d;
      }, function (er) { delete self.inflight[k]; throw er; });
      this.inflight[k] = pr;
    }
    // Pemanggil latar (prefetch/revalidasi) boleh diam saat gagal; pemanggil halaman selalu menerima galat aslinya,
    // walau ia menumpang pada permintaan latar yang sedang berjalan (perbaikan v1.0.1).
    return latar ? pr.catch(function () { return null; }) : pr;
  },
  _antre: function (a, p, diam) {
    var self = this;
    return new Promise(function (ok, gagal) {
      if (!self.antre) { self.antre = []; setTimeout(function () { self._kirimAntre(); }, 0); }
      self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
    });
  },
  _kirimAntre: function () {
    var q = this.antre; this.antre = null;
    while (q && q.length) {
      var paket = q.splice(0, 10);
      if (paket.length === 1) { var j = paket[0]; API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal); continue; }
      (function (paket) {
        API.panggil('batch', { calls: paket.map(function (j) { return { action: j.a, payload: j.p }; }) }, { diam: paket.every(function (j) { return j.diam; }) })
          .then(function (hasil) {
            paket.forEach(function (j, i) {
              var r = hasil[i] || {};
              if (r.tokenBaru) { API.token = r.tokenBaru; Sesi.simpanToken(r.tokenBaru); }
              if (r.ok) j.ok(r.data);
              else { if (r.error && r.error.code === 'AUTH_REQUIRED') Sesi.berakhir(r.error.message); j.gagal(new ApiError((r.error || {}).code, (r.error || {}).message)); }
            });
          }, function (er) { paket.forEach(function (j) { j.gagal(er); }); });
      })(paket);
    }
  },
  setelahTulis: function (minta, hasil) {
    this.epoch++; var c = this.c, self = this;
    Object.keys(c).forEach(function (k) { c[k].basi = true; c[k].tulis = true; });
    (hasil || []).forEach(function (r, i) { var q = minta && minta[i]; if (r && r.ok && q) self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) }; });
    this.simpanSesi();
  },
  hapusSemua: function () { this.c = {}; this.inflight = {}; this.epoch++; try { sessionStorage.removeItem('swr_mas'); } catch (e) { } },
  prefetch: function (daftar, segera) {
    var self = this, f = function () { daftar.forEach(function (x) { var k = self.kunci(x[0], x[1]); if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true); }); };
    if (segera) f(); else if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 2500 }); else setTimeout(f, 900);
  },
  simpanSesi: debounce(function () { try { var o = {}; Object.keys(Data.c).sort(function (a, b) { return Data.c[b].t - Data.c[a].t; }).slice(0, 30).forEach(function (k) { o[k] = Data.c[k]; }); sessionStorage.setItem('swr_mas', JSON.stringify(o)); } catch (e) { } }, 1200),
  pulihkanSesi: function () { try { var o = JSON.parse(sessionStorage.getItem('swr_mas') || '{}'); Object.keys(o).forEach(function (k) { o[k].basi = true; Data.c[k] = o[k]; }); } catch (e) { } }
};
function Q(a, p, o) { return Data.ambil(a, p, o); }   // baca (cache dulu)
function T(a, p, o) { return API.panggil(a, p, o); }  // tulis

/* ---------- Sesi ---------- */
var Sesi = {
  boot: null,
  ada: function () { return !!API.token; },
  muatToken: function () { try { API.token = localStorage.getItem('mas_token') || ''; } catch (e) { } },
  simpanToken: function (t) { try { localStorage.setItem('mas_token', t); } catch (e) { } },
  bootTersimpan: function () { try { return JSON.parse(sessionStorage.getItem('mas_boot') || 'null'); } catch (e) { return null; } },
  terapkanBoot: function (b) { this.boot = b; try { sessionStorage.setItem('mas_boot', JSON.stringify(b)); } catch (e) { } Shell.perbarui(); },
  hapus: function () { API.token = ''; this.boot = null; Data.hapusSemua(); try { localStorage.removeItem('mas_token'); sessionStorage.removeItem('mas_boot'); } catch (e) { } },
  berakhir: function (pesan) { if (!API.token) return; this.hapus(); Shell.layarMasuk(pesan || 'Sesi berakhir. Silakan masuk lagi.'); },
  masuk: function (sandi) {
    Data.hapusSemua();
    var tujuan = Router.parse(), d = Halaman[tujuan.id] || Halaman.dashboard;
    var muat = d.muat ? d.muat(tujuan) : [];
    return T('auth.login', { sandi: sandi }, { lengkap: true, sesudah: [['app.boot', {}]].concat(muat) }).then(function (res) {
      API.token = res.data.token; Sesi.simpanToken(res.data.token);
      var boot = res.sesudah && res.sesudah[0];
      if (!boot || !boot.ok) return T('app.boot', {}).then(function (b) { Sesi.terapkanBoot(b); });
      Sesi.terapkanBoot(boot.data);
    });
  }
};

/* ---------- Router instan ---------- */
var Halaman = {}, HST = {};
var Router = {
  seq: 0,
  daftar: function (id, def) { Halaman[id] = def; },
  parse: function () {
    var h = location.hash.replace(/^#\/?/, '') || 'dashboard', i = h.indexOf('?'), path = i > -1 ? h.slice(0, i) : h, qs = i > -1 ? h.slice(i + 1) : '';
    var parts = path.split('/'), q = {};
    qs.split('&').forEach(function (kv) { if (!kv) return; var x = kv.split('='); q[decodeURIComponent(x[0])] = decodeURIComponent(x[1] || ''); });
    return { id: parts[0], arg: decodeURIComponent(parts[1] || ''), q: q };
  },
  ke: function (hash) { if (location.hash === hash) this.tampilkan(); else location.hash = hash; },
  tampilkan: function (diam) {
    var self = this, r = this.parse(), def = Halaman[r.id] || Halaman.dashboard, seq = ++this.seq, wadah = $('#isi');
    var el = document.createElement('div'); el.className = 'isi-hal';
    var ctx = { el: el, q: r.q, arg: r.arg, id: r.id, basi: function () { return seq !== self.seq; }, _nanti: [], nanti: function (f) { this._nanti.push(f); } };
    Shell.aktifkan(def.menu || r.id, typeof def.judul === 'function' ? def.judul(r) : def.judul);
    var gulir = window.scrollY, skel = diam ? 0 : setTimeout(function () { if (!ctx.basi()) wadah.innerHTML = Kerangka[def.kerangka || 'kartu'] || ''; }, 90);
    return Promise.resolve().then(function () { return def.render(ctx); }).then(function () {
      clearTimeout(skel); if (ctx.basi()) return;
      wadah.replaceChildren(el);
      if (diam) window.scrollTo(0, gulir); else { el.classList.add('muncul'); window.scrollTo(0, 0); }
      ctx._nanti.forEach(function (f) { f(); });
    }, function (err) {
      clearTimeout(skel); if (ctx.basi()) return;
      wadah.innerHTML = '<div class="kosong">' + ic('awas', 'besar merah') + '<h3>Gagal memuat</h3><p>' + esc(err.message) + '</p><button class="btn utama" onclick="Router.tampilkan()">' + ic('ulang') + 'Coba lagi</button></div>';
    });
  },
  segarkanDiam: debounce(function () {
    var a = document.activeElement;
    if (a && a.closest && a.closest('#isi') && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;    // jangan ganggu saat mengetik
    var def = Halaman[Router.parse().id]; if (def && def.diamTidak) return;
    Router.tampilkan(true);
  }, 120)
};
var Kerangka = {
  kartu: '<div class="kerangka"><div class="sk sk-judul"></div><div class="sk sk-kotak"></div><div class="sk sk-kotak"></div><div class="sk sk-kotak pendek"></div></div>',
  dash: '<div class="kerangka"><div class="sk-baris">' + '<div class="sk sk-stat"></div>'.repeat(4) + '</div><div class="sk sk-kotak tinggi"></div></div>'
};
