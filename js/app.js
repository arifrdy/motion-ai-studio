/* =====================================================================
   app.js — Shell, orkestrator pipeline, dan semua halaman Motion AI Studio.
   Halaman hanya memakai Q() (baca, cache SWR) dan T() (tulis); tidak pernah fetch langsung.
   ===================================================================== */
var STATUS = { done: ['Selesai', 'ok'], processing: ['Proses', 'warn'], error: ['Error', 'bad'], draft: ['Draft', 'draft'] };
function lencana(st) { var s = STATUS[st] || STATUS.draft; return '<span class="lencana ' + s[1] + (st === 'processing' ? ' denyut' : '') + '">' + s[0] + '</span>'; }
function thumbHtml(id, kls) { return id ? '<img class="' + (kls || 'thumb') + '" src="' + Drive.thumb(id, 360) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{className:this.className+\' kosong-thumb\',innerHTML:ic(\'film\')}))">' : '<div class="' + (kls || 'thumb') + ' kosong-thumb">' + ic('film') + '</div>'; }

/* =========================== SHELL =========================== */
var Shell = {
  tampilApp: function () { $('#masuk').hidden = true; $('#app').hidden = false; },
  layarMasuk: function (pesan) {
    $('#app').hidden = true; var m = $('#masuk'); m.hidden = false;
    $('#masukPesan').textContent = pesan || ''; $('#masukPesan').hidden = !pesan;
    setTimeout(function () { var i = $('#inSandi'); if (i) i.focus(); }, 50);
  },
  layarKonfig: function () {
    $('#app').hidden = true; var m = $('#masuk'); m.hidden = false;
    $('#formMasuk').innerHTML = '<div class="catatan bad">' + ic('awas') + '<div><b>Konfigurasi belum lengkap</b><p>Isi <code>GAS_API_URL</code> di berkas <code>js/config.js</code> dengan URL Aplikasi Web Apps Script (berakhiran <code>/exec</code>), lalu kirim ulang ke GitHub.</p></div></div>';
  },
  aktifkan: function (menu, judul) {
    $$('[data-menu]').forEach(function (a) { a.classList.toggle('aktif', a.dataset.menu === menu); });
    $('#judulHal').textContent = judul || 'Motion AI Studio';
    document.title = (judul ? judul + ' — ' : '') + 'Motion AI Studio';
  },
  perbarui: function () {
    var b = Sesi.boot || {}, nama = (b.me && b.me.nama) || 'Kreator';
    $('#avatar').textContent = nama.split(/\s+/).map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase();
    $('#avatar').title = nama;
    var s = b.siap || {}, kurang = ['ai', 'gambar', 'suara', 'video'].filter(function (k) { return s[k] === false; });
    $('#pitaSiap').hidden = !kurang.length;
    $('#pitaSiap').innerHTML = kurang.length ? ic('kunci') + '<span>Lengkapi kunci layanan: <b>' + kurang.map(function (k) { return { ai: 'AI teks', gambar: 'Gambar', suara: 'Suara ElevenLabs', video: 'Perakit video' }[k]; }).join(', ') + '</b></span><a href="#/pengaturan">Atur sekarang ' + ic('kanan') + '</a>' : '';
    this.lencana();
  },
  lencana: function () {
    var d = Data.intip('dash.data', {}), n = Object.keys(Pipa.jalan).length;
    if (d) n += d.proyek.filter(function (p) { return p.status === 'error' || (p.status === 'processing' && !Pipa.jalan[p.id]); }).length;
    $('#titikLonceng').hidden = !n;
  }
};

/* ====================== ORKESTRATOR PIPELINE ====================== */
function paralel(daftar, n, fn) {
  var i = 0, galat = null;
  function pekerja() { if (galat || i >= daftar.length) return Promise.resolve(); var x = daftar[i++]; return fn(x).then(pekerja, function (e) { galat = galat || e; }); }
  var w = []; for (var k = 0; k < Math.min(n, daftar.length); k++) w.push(pekerja());
  return Promise.all(w).then(function () { if (galat) throw galat; });
}
var Pipa = {
  jalan: {},
  _set: function (id, st) {
    if (st) this.jalan[id] = Object.assign(this.jalan[id] || {}, st); else delete this.jalan[id];
    Router.segarkanDiam(); Shell.lencana();
  },
  /** Jalankan langkah dari..sampai untuk satu proyek. o.ulang: buat ulang semua media. */
  proses: function (id, dari, sampai, o) {
    o = o || {}; var self = this;
    if (this.jalan[id]) { UI.toast('Pipeline proyek ini sedang berjalan.', 'warn'); return Promise.resolve(false); }
    this._set(id, { step: dari, pesan: 'Menyiapkan…' });
    var langkah = Promise.resolve();
    for (var s = dari; s <= sampai; s++) (function (s) { langkah = langkah.then(function () { return self._langkah(id, s, o); }); })(s);
    return langkah.then(function () { self._set(id, null); return true; }, function (e) {
      self._set(id, null); Data.setelahTulis(); UI.toast(e.message, 'bad'); return false;
    });
  },
  _langkah: function (id, s, o) {
    var self = this, sesudah = [['proj.get', { id: id }]];
    if (s === 1) { this._set(id, { step: 1, pesan: 'Mengambil & menganalisis sumber…', sel: 0, total: 0 }); return T('pipe.analisis', { id: id }, { sesudah: sesudah }); }
    if (s === 2) { this._set(id, { step: 2, pesan: 'AI sedang menulis narasi komedi…' }); return T('pipe.narasi', { id: id }, { sesudah: sesudah }); }
    if (s === 3 || s === 4) {
      var kol = s === 3 ? 'gambar' : 'audio';
      return Q('proj.get', { id: id }, { paksa: true }).then(function (d) {
        var perlu = d.scenes.filter(function (x) { return o.ulang || !x[kol]; }), total = d.scenes.length, sel = total - perlu.length;
        self._set(id, { step: s, sel: sel, total: total, pesan: (s === 3 ? 'Membuat gambar' : 'Membuat suara') + ' ' + sel + '/' + total });
        return paralel(perlu, 2, function (sc) {
          return T(s === 3 ? 'pipe.gambar' : 'pipe.suara', { project_id: id, scene_no: sc.no }, { diam: true }).then(function () {
            sel++; self._set(id, { sel: sel, pesan: (s === 3 ? 'Membuat gambar' : 'Membuat suara') + ' ' + sel + '/' + total });
          });
        });
      });
    }
    if (s === 5) {
      this._set(id, { step: 5, persen: 3, pesan: 'Mengirim ke perakit video…' });
      return T('pipe.rakit', { id: id }).then(function () { return self.tungguRender(id); });
    }
  },
  tungguRender: function (id) {
    var self = this, i = 0;
    if (!this.jalan[id]) this.jalan[id] = { step: 5, persen: 5, pesan: 'Merakit video…' };
    function putar() {
      return jeda(i < 3 ? 4000 : 7000).then(function () {
        i++;
        return T('pipe.cek', { id: id }, { diam: true, sesudah: [['proj.get', { id: id }]] }).then(function (r) {
          self._set(id, { step: 5, persen: r.persen || 5, pesan: r.status === 'done' ? 'Selesai!' : 'Merakit video… (' + (r.pesan || 'antre') + ')' });
          if (r.status === 'done') { UI.toast('Video selesai dirakit! 🎬', 'ok'); return r; }
          if (r.status === 'error') throw new Error('Render gagal: ' + (r.pesan || 'tanpa keterangan'));
          if (i > 90) throw new Error('Render masih berjalan. Server akan menyelesaikannya otomatis; cek lagi nanti.');
          return putar();
        });
      });
    }
    return putar();
  },
  /** Tombol "Lanjutkan" di daftar proyek: pilih langkah yang tepat. */
  lanjutkan: function (p) {
    var id = p.id;
    if (p.status === 'error' && p.error_step) {
      var dari = p.error_step, sampai = dari <= 2 ? 2 : dari === 5 ? 5 : 4;
      Router.ke('#/pipeline/' + id);
      return this.proses(id, dari, sampai).then(function (ok) { if (ok && sampai === 2) Router.ke('#/skrip/' + id); });
    }
    if (p.status === 'processing' && p.stage >= 4 && !this.jalan[id]) { Router.ke('#/pipeline/' + id); this.jalan[id] = { step: 5, persen: 5, pesan: 'Mengecek render…' }; return this.tungguRender(id).then(function () { delete Pipa.jalan[id]; Router.segarkanDiam(); }, function (e) { delete Pipa.jalan[id]; UI.toast(e.message, 'bad'); }); }
    if (p.stage < 2) { Router.ke('#/pipeline/' + id); return this.proses(id, p.stage + 1, 2).then(function (ok) { if (ok) Router.ke('#/skrip/' + id); }); }
    if (p.stage === 2) return Router.ke('#/skrip/' + id);
    if (p.stage === 3) { Router.ke('#/preview/' + id); return this.proses(id, 3, 4); }
    Router.ke('#/preview/' + id);
  }
};

/* ====================== PEMUTAR AUDIO ====================== */
var Pemutar = {
  a: null, id: '',
  toggle: function (btn, fileId) {
    if (!this.a) { this.a = new Audio(); this.a.preload = 'none'; this.a.onended = this.a.onpause = function () { Pemutar.tandai(null); }; this.a.onerror = function () { UI.toast('Audio tidak bisa diputar di sini. Buka lewat Drive.', 'warn'); Pemutar.tandai(null); }; }
    if (this.id === fileId && !this.a.paused) { this.a.pause(); return; }
    this.id = fileId; this.a.src = fileId.indexOf('data:') === 0 ? fileId : Drive.unduh(fileId);
    this.a.play().then(function () { Pemutar.tandai(fileId); }, function () { });
  },
  tandai: function (id) { $$('[data-putar]').forEach(function (b) { var on = id && b.dataset.putar === id; b.closest('.pemutar') && b.closest('.pemutar').classList.toggle('main', !!on); b.innerHTML = ic(on ? 'jeda' : 'play'); }); }
};
function pemutarHtml(fileId, detik, tambahan) {
  var bar = ''; for (var i = 0; i < 18; i++) bar += '<i style="--h:' + (30 + ((i * 37) % 70)) + '%"></i>';
  return '<div class="pemutar">' + (fileId ? '<button class="btn-putar" data-putar="' + esc(fileId) + '" aria-label="Putar narasi">' + ic('play') + '</button>' : '<span class="btn-putar mati">' + ic('play') + '</span>') +
    '<div class="gelombang">' + bar + '</div><span class="mono">' + (fileId ? Fmt.detik(detik) : 'belum ada') + '</span>' + (tambahan || '') + '</div>';
}

/* ====================== DASHBOARD ====================== */
function filterProyek(list, f) {
  var cari = (HST.cari || '').toLowerCase();
  return list.filter(function (p) { return (!f || f === 'semua' || p.status === f) && (!cari || (p.title + ' ' + p.id).toLowerCase().indexOf(cari) > -1); });
}
function barisProyek(p) {
  var live = Pipa.jalan[p.id], st = live ? 'processing' : p.status;
  return '<article class="proyek" data-id="' + esc(p.id) + '">' +
    '<a href="#/pipeline/' + esc(p.id) + '" class="proyek-thumb" aria-label="Detail">' + thumbHtml(p.thumb) + '</a>' +
    '<div class="proyek-isi"><a href="#/pipeline/' + esc(p.id) + '" class="proyek-judul">' + esc(p.title) + '</a>' +
    '<div class="meta">Mode: ' + (p.mode === 'link' ? 'Link' : 'Ide') + ' · ' + p.scenes + ' scene · ' + (p.detik || '-') + ' dtk</div>' +
    '<div class="meta tgl">' + Fmt.tgl(p.created_at) + (live ? ' · <span class="kuning">' + esc(live.pesan || '') + '</span>' : p.status === 'error' ? ' · <span class="merah">Gagal di langkah ' + p.error_step + '</span>' : '') + '</div>' +
    '<div class="aksi-hp">' + lencana(st) + '<a href="#/pipeline/' + esc(p.id) + '">Detail</a><button data-aksi="lanjut">Lanjutkan</button><button data-aksi="hapus" class="merah">Hapus</button></div></div>' +
    '<div class="proyek-kanan">' + lencana(st) + '<div class="menu-titik"><button class="btn ikon" data-aksi="menu" aria-label="Aksi">' + ic('titik') + '</button>' +
    '<div class="tarik" hidden><a href="#/pipeline/' + esc(p.id) + '">' + ic('mata') + 'Detail</a><button data-aksi="lanjut">' + ic('play') + 'Lanjutkan</button>' +
    (p.stage >= 2 ? '<a href="#/skrip/' + esc(p.id) + '">' + ic('skrip') + 'Editor skrip</a><a href="#/preview/' + esc(p.id) + '">' + ic('gambar') + 'Aset & rakit</a>' : '') +
    '<button data-aksi="hapus" class="merah">' + ic('hapus') + 'Hapus</button></div></div></div></article>';
}
function pasangAksiProyek(el, list) {
  el.addEventListener('click', function (e) {
    var b = e.target.closest('[data-aksi]'); if (!b) { $$('.tarik', el).forEach(function (t) { t.hidden = true; }); return; }
    var art = b.closest('[data-id]'), p = art && list.find(function (x) { return x.id === art.dataset.id; });
    if (b.dataset.aksi === 'menu') { e.stopPropagation(); var t = b.nextElementSibling, buka = t.hidden; $$('.tarik', el).forEach(function (x) { x.hidden = true; }); t.hidden = !buka; return; }
    if (b.dataset.aksi === 'filter') { HST.filter = b.dataset.f; Router.segarkanDiam(); return; }
    if (!p) return;
    if (b.dataset.aksi === 'lanjut') Pipa.lanjutkan(p);
    if (b.dataset.aksi === 'hapus') UI.konfirmasi('Hapus proyek <b>' + esc(p.title) + '</b>? Semua scene dan file di Drive ikut dipindah ke Sampah.', { bahaya: true, ok: 'Hapus' }).then(function (y) {
      if (!y) return; art.classList.add('pudar');
      T('proj.hapus', { id: p.id }, { sesudah: [['dash.data', {}]] }).then(function (r) { UI.toast(r.pesan, 'ok'); Router.segarkanDiam(); }, function (er) { art.classList.remove('pudar'); UI.toast(er.message, 'bad'); });
    });
  });
}
function chipFilter(list) {
  var f = HST.filter || 'semua', n = function (s) { return s === 'semua' ? list.length : list.filter(function (p) { return p.status === s; }).length; };
  return '<div class="chips">' + [['semua', 'Semua'], ['done', 'Selesai'], ['processing', 'Proses'], ['error', 'Error'], ['draft', 'Draft']].map(function (x) {
    return '<button class="chip' + (f === x[0] ? ' aktif' : '') + '" data-aksi="filter" data-f="' + x[0] + '">' + x[1] + ' <small>' + n(x[0]) + '</small></button>';
  }).join('') + '</div>';
}
Router.daftar('dashboard', {
  judul: 'Channel Dashboard', kerangka: 'dash', menu: 'dashboard',
  muat: function () { return [['dash.data', {}]]; },
  render: function (ctx) {
    return Q('dash.data', {}).then(function (d) {
      if (ctx.basi()) return;
      var s = d.stat, list = filterProyek(d.proyek, HST.filter), t = d.terbaru;
      var kartu = [['video', s.total, 'Total Video', s.proses ? s.proses + ' proses' : 'semua'], ['jam', s.rataMs ? Fmt.durasi(s.rataMs) : '-', 'Rata-rata Proses', 'per video'],
        ['sukses', s.bulanIni, 'Selesai Bulan Ini', new Date().toLocaleDateString('id-ID', { month: 'short' })], ['kilat', s.sukses + '%', 'Tingkat Sukses', 'done vs error']];
      ctx.el.innerHTML = '<div class="dash"><div class="dash-utama">' +
        '<section class="stat-grid">' + kartu.map(function (k) { return '<div class="stat"><div class="stat-k"><span class="stat-ikon">' + ic(k[0]) + '</span><span class="pil">' + esc(k[3]) + '</span></div><b>' + esc(k[1]) + '</b><span>' + k[2] + '</span></div>'; }).join('') + '</section>' +
        '<section class="kartu"><div class="kartu-k"><h2>My Projects</h2><a href="#/proyek" class="tautan">Lihat semua ' + ic('kanan') + '</a></div>' + chipFilter(d.proyek) +
        '<div class="daftar-proyek">' + (list.length ? list.slice(0, 8).map(barisProyek).join('') : '<div class="kosong kecil">' + ic('film', 'besar') + '<h3>' + (d.proyek.length ? 'Tidak ada yang cocok' : 'Belum ada proyek') + '</h3><p>Mulai dari link berita atau ide Anda sendiri.</p><a class="btn utama" href="#/buat">' + ic('kilau') + 'Buat video pertama</a></div>') + '</div></section></div>' +
        '<aside class="dash-sisi">' +
        '<section class="kartu"><div class="kartu-k"><h2>Video Terbaru</h2>' + (t ? '<span class="lencana ok">Siap posting</span>' : '') + '</div>' +
        (t ? '<a class="pratinjau-916" href="#/preview/' + esc(t.id) + '">' + thumbHtml(t.thumb, 'penuh') + '<span class="tombol-main">' + ic('play') + '</span></a><h3 class="judul-video">' + esc(t.title) + '</h3><p class="meta">' + t.scenes + ' scene · ' + Fmt.relatif(t.updated_at) + '</p>' +
          '<div class="tautan-list"><a href="#/preview/' + esc(t.id) + '">Lihat detail' + ic('kanan') + '</a><a href="#/skrip/' + esc(t.id) + '">Edit video' + ic('kanan') + '</a>' + (t.video_file_id ? '<a href="' + Drive.unduh(t.video_file_id) + '" target="_blank" rel="noopener">Unduh .mp4' + ic('unduh') + '</a>' : t.video_url ? '<a href="' + esc(t.video_url) + '" target="_blank" rel="noopener">Buka video' + ic('luar') + '</a>' : '') + '</div>'
          : '<div class="kosong kecil">' + ic('video', 'besar') + '<p>Video yang selesai dirakit akan muncul di sini.</p></div>') + '</section>' +
        '<section class="kartu biru"><h2>Creator Tools</h2><div class="alat">' +
        '<a href="#/buat?mode=link">' + ic('link') + '<span>Dari Link</span></a><a href="#/buat?mode=ide">' + ic('ide') + '<span>Dari Ide</span></a>' +
        '<button data-aksi="resume">' + ic('play') + '<span>Lanjutkan Pipeline</span></button><a href="#/pengaturan?tab=suara">' + ic('suara') + '<span>Pengaturan Suara</span></a></div></section>' +
        '<section class="kartu merah-solid"><h2>Better Content, Bigger Dreams.</h2><a href="#/buat">Ayo bikin ' + ic('kanan') + '</a>' + ic('roket', 'hias') + '</section>' +
        '</aside></div>';
      pasangAksiProyek(ctx.el, d.proyek);
      ctx.el.querySelector('[data-aksi="resume"]').onclick = function () {
        var p = d.proyek.find(function (x) { return x.status !== 'done'; });
        if (p) Pipa.lanjutkan(p); else UI.toast('Semua proyek sudah selesai. Buat yang baru!', 'ok');
      };
      Shell.lencana();
    });
  }
});
Router.daftar('proyek', {
  judul: 'Projects', menu: 'proyek', muat: function () { return [['dash.data', {}]]; },
  render: function (ctx) {
    if (ctx.q.f) HST.filter = ctx.q.f;
    return Q('dash.data', {}).then(function (d) {
      if (ctx.basi()) return;
      var list = filterProyek(d.proyek, HST.filter);
      ctx.el.innerHTML = '<section class="kartu"><div class="kartu-k"><h2>Semua Proyek <small class="redup">' + d.proyek.length + '</small></h2><a class="btn utama kecil" href="#/buat">' + ic('tambah') + 'Proyek baru</a></div>' + chipFilter(d.proyek) +
        (HST.cari ? '<p class="meta">Hasil pencarian "' + esc(HST.cari) + '" · <button class="tautan" data-hapuscari>hapus</button></p>' : '') +
        '<div class="daftar-proyek">' + (list.length ? list.map(barisProyek).join('') : '<div class="kosong kecil"><p>Tidak ada proyek.</p></div>') + '</div></section>';
      pasangAksiProyek(ctx.el, d.proyek);
      var hc = ctx.el.querySelector('[data-hapuscari]'); if (hc) hc.onclick = function () { HST.cari = ''; $('#cariGlobal').value = ''; Router.segarkanDiam(); };
    });
  }
});

/* ====================== BUAT VIDEO BARU ====================== */
Router.daftar('buat', {
  judul: 'Create New Video', menu: 'buat', diamTidak: true,
  render: function (ctx) {
    var b = Sesi.boot || {}, set = b.setting || {};
    var st = HST.buat = HST.buat || { mode: 'link', urls: ['', '', ''], ide: '', style: set.GAYA_DEFAULT || 'Sarkastik', durasi: +set.DURASI_DEFAULT || 60, pid: '', hasil: null };
    if (ctx.q.mode && !st.pid) st.mode = ctx.q.mode === 'ide' ? 'ide' : 'link';
    var gambar = function () {
      var hasilHtml = '';
      if (st.hasil) {
        hasilHtml = '<section class="kartu sorot"><div class="kartu-k"><h2>' + ic('kilau') + ' Hasil analisis AI</h2><button class="tautan" data-aksi="ulangi">Mulai ulang</button></div>' +
          '<p class="topik">' + esc(st.hasil.proyek.topik) + '</p>' + (st.hasil.proyek.sudut ? '<p class="teks2">' + esc(st.hasil.proyek.sudut) + '</p>' : '') +
          '<div class="sumber-list">' + st.hasil.sumber.map(function (s) {
            return '<div class="sumber ' + (s.status === 'gagal' ? 'gagal' : '') + '"><div class="sumber-k"><b>' + esc(s.title || s.url) + '</b><span class="skor">' + (s.status === 'gagal' ? 'gagal' : s.skor + '/100') + '</span></div><p>' + esc(s.summary) + '</p><a href="' + esc(s.url) + '" target="_blank" rel="noopener" class="meta">' + esc(s.url.replace(/^https?:\/\//, '').slice(0, 60)) + ' ' + ic('luar') + '</a></div>';
          }).join('') + '</div></section>';
      }
      ctx.el.innerHTML = '<div class="kolom-sempit">' +
        '<div class="mode-grid">' + [['link', 'link', 'Dari Link Berita', 'Tempel 1–5 URL berita terpercaya'], ['ide', 'ide', 'Dari Ide Anda', 'Ketik topik atau konsep video']].map(function (m) {
          return '<button class="mode' + (st.mode === m[0] ? ' aktif' : '') + '" data-mode="' + m[0] + '"' + (st.pid ? ' disabled' : '') + '><span class="mode-ikon">' + ic(m[1]) + '</span><span><b>' + m[2] + '</b><small>' + m[3] + '</small></span></button>';
        }).join('') + '</div>' +
        (st.mode === 'link' ? '<section class="kartu"><div class="kartu-k"><h3>Sumber Berita (URL)</h3><span class="pil">1–5 sumber</span></div><div class="url-list">' +
          st.urls.map(function (u, i) { return '<label class="masukan ikon-kiri">' + ic('globe') + '<input type="url" inputmode="url" data-url="' + i + '" value="' + esc(u) + '" placeholder="https://situs-berita.com/artikel" ' + (st.pid ? 'readonly' : '') + '></label>'; }).join('') + '</div>' +
          (st.urls.length < 5 && !st.pid ? '<button class="tautan" data-aksi="tambahUrl">' + ic('tambah') + 'Tambah URL lain</button>' : '') +
          (!st.pid ? '<button class="btn utama lebar" data-aksi="analisis" data-sibuk="Menganalisis sumber…">' + ic('cari') + 'Analisis Sumber</button>' : '') + '</section>' : '') +
        hasilHtml +
        '<section class="kartu"><div class="kartu-k"><h3>' + (st.mode === 'link' ? 'Catatan / Arahan Tambahan' : 'Ide Video Anda') + '</h3><span class="meta">' + (st.mode === 'link' ? 'Opsional' : 'Wajib') + '</span></div>' +
        '<textarea data-ide rows="4" placeholder="Contoh: Kucing yang jadi presiden dan kebijakan pertamanya adalah wajib tidur siang">' + esc(st.ide) + '</textarea></section>' +
        '<div class="opsi-grid"><section class="kartu"><h3>Gaya Humor</h3><div class="chips">' + ['Sarkastik', 'Absurd', 'Edukatif-Lucu'].map(function (g) { return '<button class="chip besar' + (st.style === g ? ' aktif' : '') + '" data-style="' + g + '">' + g + '</button>'; }).join('') + '</div></section>' +
        '<section class="kartu"><h3>Durasi</h3><div class="chips">' + [30, 60, 90].map(function (d) { return '<button class="chip besar' + (st.durasi === d ? ' aktif' : '') + '" data-durasi="' + d + '">' + d + 's</button>'; }).join('') + '</div></section></div>' +
        '<button class="btn utama raksasa" data-aksi="narasi" data-sibuk="AI menulis narasi…">' + ic('kilau') + 'Generate Narasi ' + ic('kanan') + '</button>' +
        (b.siap && !b.siap.ai ? '<p class="catatan warn">' + ic('awas') + '<span>Kunci AI belum diisi. <a href="#/pengaturan?tab=ai">Isi di Pengaturan</a>.</span></p>' : '') + '</div>';
    };
    gambar();
    ctx.el.addEventListener('input', function (e) {
      if (e.target.dataset.url != null) st.urls[+e.target.dataset.url] = e.target.value.trim();
      if (e.target.hasAttribute('data-ide')) st.ide = e.target.value;
    });
    ctx.el.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mode) { st.mode = t.dataset.mode; gambar(); return; }
      if (t.dataset.style) { st.style = t.dataset.style; $$('[data-style]', ctx.el).forEach(function (x) { x.classList.toggle('aktif', x === t); }); if (st.pid) T('proj.ubah', { id: st.pid, style: st.style }, { diam: true }); return; }
      if (t.dataset.durasi) { st.durasi = +t.dataset.durasi; $$('[data-durasi]', ctx.el).forEach(function (x) { x.classList.toggle('aktif', x === t); }); if (st.pid) T('proj.ubah', { id: st.pid, durasi: st.durasi }, { diam: true }); return; }
      var a = t.dataset.aksi;
      if (a === 'tambahUrl') { st.urls.push(''); gambar(); $$('[data-url]', ctx.el).pop().focus(); }
      if (a === 'ulangi') { HST.buat = null; Router.tampilkan(true); }
      if (a === 'analisis') {
        var urls = st.urls.filter(String);
        if (!urls.length) { UI.toast('Tempel minimal 1 URL berita.', 'warn'); return; }
        UI.sibuk(t, function () {
          return T('proj.buat', { mode: 'link', urls: urls, ide: st.ide, style: st.style, durasi: st.durasi }).then(function (r) {
            st.pid = r.id;
            return T('pipe.analisis', { id: r.id }, { sesudah: [['proj.get', { id: r.id }]], lengkap: true });
          }).then(function (res) { st.hasil = res.sesudah[0].data; gambar(); UI.toast('Sumber dianalisis. Cek ringkasannya, lalu Generate Narasi.', 'ok'); },
            function (er) { UI.toast(er.message, 'bad'); if (st.pid) { Q('proj.get', { id: st.pid }, { paksa: true }).then(function (d) { st.hasil = d.proyek.stage >= 1 ? d : null; gambar(); }); } });
        });
      }
      if (a === 'narasi') {
        if (st.mode === 'ide' && st.ide.trim().length < 8) { UI.toast('Tulis ide video minimal 8 karakter.', 'warn'); $('[data-ide]', ctx.el).focus(); return; }
        if (st.mode === 'link' && !st.pid) { UI.toast('Klik "Analisis Sumber" dulu.', 'warn'); return; }
        UI.sibuk(t, function () {
          var siap = st.pid ? Promise.resolve(st.pid) : T('proj.buat', { mode: 'ide', ide: st.ide, style: st.style, durasi: st.durasi }).then(function (r) { return (st.pid = r.id); });
          return siap.then(function (id) {
            var dari = st.mode === 'ide' ? 1 : 2;
            return Pipa.proses(id, dari, 2).then(function (ok) { if (ok) { HST.buat = null; Router.ke('#/skrip/' + id); } });
          }, function (er) { UI.toast(er.message, 'bad'); });
        });
      }
    });
  }
});

/* ====================== EDITOR SKRIP ====================== */
function pilihProyekHtml(list, ke, judul) {
  return '<section class="kartu"><div class="kartu-k"><h2>' + judul + '</h2></div><div class="daftar-proyek">' + (list.length ? list.map(function (p) {
    return '<a class="proyek ringkas" href="#/' + ke + '/' + esc(p.id) + '">' + thumbHtml(p.thumb) + '<div class="proyek-isi"><b class="proyek-judul">' + esc(p.title) + '</b><div class="meta">' + p.scenes + ' scene · ' + Fmt.tgl(p.updated_at) + '</div></div>' + lencana(p.status) + '</a>';
  }).join('') : '<div class="kosong kecil"><p>Belum ada proyek dengan skrip.</p><a class="btn utama" href="#/buat">Buat proyek</a></div>') + '</div></section>';
}
Router.daftar('skrip', {
  menu: 'skrip', judul: function (r) { var d = r.arg && Data.intip('proj.get', { id: r.arg }); return d ? 'Script Editor — ' + d.proyek.title : 'Script Editor'; },
  muat: function (r) { return r.arg ? [['proj.get', { id: r.arg }]] : [['dash.data', {}]]; },
  render: function (ctx) {
    if (!ctx.arg) return Q('dash.data', {}).then(function (d) { if (!ctx.basi()) ctx.el.innerHTML = pilihProyekHtml(d.proyek.filter(function (p) { return p.stage >= 2; }), 'skrip', 'Pilih proyek untuk diedit'); });
    var id = ctx.arg;
    return Q('proj.get', { id: id }).then(function (d) {
      if (ctx.basi()) return;
      Shell.aktifkan('skrip', 'Script Editor — ' + d.proyek.title);
      var live = Pipa.jalan[id], total = d.scenes.reduce(function (t, s) { return t + (s.audioDetik || s.detik); }, 0);
      if (d.proyek.stage < 2) {
        ctx.el.innerHTML = '<div class="kosong">' + ic('skrip', 'besar') + '<h3>Narasi belum dibuat</h3><p>' + (live ? esc(live.pesan) : 'Jalankan langkah Analisis & Narasi dulu.') + '</p>' + (live ? '' : '<button class="btn utama" data-aksi="buatNarasi">' + ic('kilau') + 'Buat narasi sekarang</button>') + '</div>';
        var bn = ctx.el.querySelector('[data-aksi="buatNarasi"]'); if (bn) bn.onclick = function () { Pipa.proses(id, d.proyek.stage + 1, 2); };
        return;
      }
      ctx.el.innerHTML = '<div class="kolom-sempit editor">' +
        '<div class="ringkas-proyek"><div><span class="pil">' + esc(d.proyek.style) + '</span> <span class="pil">' + d.scenes.length + ' scene</span> <span class="pil">±' + Math.round(total) + ' dtk</span></div>' +
        '<button class="tautan" data-aksi="judul">' + ic('pensil') + 'Ubah judul</button></div>' +
        (live ? '<div class="catatan warn">' + ic('muat', 'putar') + '<span>' + esc(live.pesan) + '</span></div>' : '') +
        d.scenes.map(function (s, i) {
          return '<article class="scene" data-sid="' + esc(s.id) + '"><div class="scene-k"><span class="lencana kuning">Scene ' + s.no + '</span>' + (s.label ? '<span class="label-scene">' + esc(s.label) + '</span>' : '') + '<span class="meta">~' + Math.round(s.audioDetik || s.detik) + 's</span>' +
            '<span class="ruang"></span><button class="btn ikon kecil" data-aksi="naik" ' + (i ? '' : 'disabled') + ' aria-label="Naikkan">' + ic('naik') + '</button><button class="btn ikon kecil" data-aksi="turun" ' + (i < d.scenes.length - 1 ? '' : 'disabled') + ' aria-label="Turunkan">' + ic('turun') + '</button></div>' +
            '<div class="scene-narasi" data-tampil>' + esc(s.narasi) + '</div>' +
            '<div class="scene-visual">' + ic('gambar') + '<span>' + (esc(s.visual) || '<i class="redup">Belum ada deskripsi visual</i>') + '</span></div>' +
            '<div class="scene-media">' + (s.gambar ? '<span class="ok-kecil">' + ic('cek') + 'gambar</span>' : '') + (s.audio ? '<span class="ok-kecil">' + ic('cek') + 'suara</span>' : '') + '</div>' +
            '<div class="scene-aksi"><button class="aksi-teks oranye" data-aksi="regen" data-sibuk="Menulis ulang…">' + ic('ulang') + 'Regenerate</button><button class="aksi-teks biru" data-aksi="edit">' + ic('pensil') + 'Edit</button><span class="ruang"></span><button class="aksi-teks merah" data-aksi="hapus">' + ic('hapus') + 'Hapus Scene</button></div></article>';
        }).join('') +
        '</div><div class="bilah-bawah"><button class="tautan" data-aksi="tambah">' + ic('tambah') + 'Tambah Scene</button><span class="ruang"></span>' +
        '<button class="btn utama" data-aksi="media" ' + (live ? 'disabled' : '') + '>Generate Gambar & Suara ' + ic('kanan') + '</button></div>';
      ctx.el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-aksi]'); if (!b) return;
        var art = b.closest('[data-sid]'), sid = art && art.dataset.sid, sc = sid && d.scenes.find(function (x) { return x.id === sid; }), a = b.dataset.aksi;
        var segar = function (r) { return Q('proj.get', { id: id }, { paksa: true }).then(function () { Router.segarkanDiam(); return r; }); };
        if (a === 'judul') UI.panel({ judul: 'Ubah judul video', isi: '<input class="input" id="inJudul" maxlength="80" value="' + esc(d.proyek.title) + '">', kaki: '<button class="btn utama" id="okJudul">Simpan</button>' }).el.querySelector('#okJudul').onclick = function () {
          var v = $('#inJudul').value.trim(); if (!v) return; var pan = this.closest('.lapis');
          T('proj.ubah', { id: id, title: v }, { sesudah: [['proj.get', { id: id }]] }).then(function () { pan.remove(); Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); });
        };
        if (a === 'edit') {
          var pan = UI.panel({ judul: 'Edit Scene ' + sc.no, isi: '<label class="lbl">Label</label><input class="input" id="eLabel" value="' + esc(sc.label) + '" maxlength="20"><label class="lbl">Narasi (dibacakan suara)</label><textarea id="eNarasi" rows="5">' + esc(sc.narasi) + '</textarea><label class="lbl">Deskripsi visual (prompt gambar, bahasa Inggris)</label><textarea id="eVisual" rows="4">' + esc(sc.visual) + '</textarea><p class="meta">Mengubah narasi menghapus suara scene ini; mengubah visual menghapus gambarnya (dibuat ulang nanti).</p>',
            kaki: '<button class="btn" data-tutup>Batal</button><button class="btn utama" id="eSimpan">Simpan</button>' });
          pan.el.querySelector('#eSimpan').onclick = function () {
            var btn = this;
            UI.sibuk(btn, function () { return T('scene.simpan', { id: sid, label: $('#eLabel').value, narasi: $('#eNarasi').value, visual: $('#eVisual').value }, { sesudah: [['proj.get', { id: id }]] }).then(function (r) { pan.tutup(); UI.toast(r.basi.length ? 'Disimpan. ' + (r.basi.indexOf('audio') > -1 ? 'Suara' : 'Gambar') + ' scene ini perlu dibuat ulang.' : 'Scene disimpan.', 'ok'); Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); }); });
          };
        }
        if (a === 'regen') UI.panel({ judul: 'Regenerate Scene ' + sc.no, isi: '<label class="lbl">Arahan untuk AI (opsional)</label><input class="input" id="rArah" placeholder="mis. lebih absurd, sebut harga cabai">', kaki: '<button class="btn utama" id="rOk" data-sibuk="Menulis ulang…">' + ic('kilau') + 'Tulis ulang</button>' }).el.querySelector('#rOk').onclick = function () {
          var btn = this, pan = btn.closest('.lapis');
          UI.sibuk(btn, function () { return T('scene.regen', { id: sid, arahan: $('#rArah').value }, { sesudah: [['proj.get', { id: id }]] }).then(function () { pan.remove(); UI.toast('Scene ' + sc.no + ' ditulis ulang.', 'ok'); Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); }); });
        };
        if (a === 'hapus') UI.konfirmasi('Hapus scene ' + sc.no + '?', { bahaya: true, ok: 'Hapus' }).then(function (y) { if (y) T('scene.hapus', { id: sid }, { sesudah: [['proj.get', { id: id }]] }).then(function () { Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); }); });
        if (a === 'naik' || a === 'turun') {
          var ids = d.scenes.map(function (x) { return x.id; }), i = ids.indexOf(sid), j = a === 'naik' ? i - 1 : i + 1;
          ids[i] = ids[j]; ids[j] = sid;
          var lain = art[a === 'naik' ? 'previousElementSibling' : 'nextElementSibling'];
          if (lain && lain.classList.contains('scene')) { if (a === 'naik') art.parentNode.insertBefore(art, lain); else art.parentNode.insertBefore(lain, art); }
          T('scene.urut', { project_id: id, ids: ids }, { sesudah: [['proj.get', { id: id }]] }).then(function () { Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); Router.segarkanDiam(); });
        }
        if (a === 'tambah') T('scene.tambah', { project_id: id }, { sesudah: [['proj.get', { id: id }]] }).then(function (r) { Router.segarkanDiam(); UI.toast('Scene ' + r.no + ' ditambahkan. Klik Edit untuk mengisi.', 'ok'); }, function (er) { UI.toast(er.message, 'bad'); });
        if (a === 'media') { Router.ke('#/preview/' + id); Pipa.proses(id, 3, 4); }
      });
    });
  }
});

/* ====================== PREVIEW & PUBLISH ====================== */
Router.daftar('preview', {
  menu: 'aset', judul: 'Preview & Publish',
  muat: function (r) { return r.arg ? [['proj.get', { id: r.arg }]] : [['dash.data', {}]]; },
  render: function (ctx) {
    if (!ctx.arg) return Q('dash.data', {}).then(function (d) { if (!ctx.basi()) ctx.el.innerHTML = pilihProyekHtml(d.proyek.filter(function (p) { return p.stage >= 2; }), 'preview', 'Pilih proyek untuk dipratinjau'); });
    var id = ctx.arg;
    return Q('proj.get', { id: id }).then(function (d) {
      if (ctx.basi()) return;
      var pj = d.proyek, live = Pipa.jalan[id], lengkap = d.siap.total && d.siap.gambar === d.siap.total && d.siap.suara === d.siap.total;
      var merender = (live && live.step === 5) || (pj.status === 'processing' && pj.render_id && pj.stage >= 4);
      var dur = d.scenes.reduce(function (t, s) { return t + (s.audioDetik || s.detik); }, 0);
      var bagianRakit;
      if (pj.status === 'done') {
        bagianRakit = '<section class="kartu hasil"><div class="kartu-k"><span class="hijau">' + ic('sukses') + 'Render selesai</span><span class="meta">1080 × 1920 · 9:16</span></div>' +
          (pj.video_file_id ? '<div class="video-916"><iframe src="' + Drive.pratinjau(pj.video_file_id) + '" allow="autoplay" allowfullscreen loading="lazy" title="Pratinjau video"></iframe></div>' : '<a class="btn" href="' + esc(pj.video_url) + '" target="_blank" rel="noopener">' + ic('luar') + 'Buka video</a>') +
          '<div class="baris-tombol">' + (pj.video_file_id ? '<a class="btn hijau" href="' + Drive.unduh(pj.video_file_id) + '" target="_blank" rel="noopener">' + ic('unduh') + 'Download .mp4</a>' : '') +
          '<button class="btn" data-aksi="salinLink">' + ic('link') + 'Salin Link Drive</button><button class="btn" data-aksi="rakit">' + ic('ulang') + 'Rakit ulang</button></div></section>';
      } else if (merender) {
        var persen = live ? live.persen || 5 : 10;
        bagianRakit = '<section class="kartu rakit">' + ic('muat', 'besar kuning putar') + '<h3>Merakit video…</h3><p class="meta">' + esc(live ? live.pesan : 'Render berjalan di server. Halaman ini memperbarui otomatis.') + '</p>' +
          '<b class="persen">' + persen + '%</b><div class="progres"><i style="width:' + persen + '%"></i></div>' + (live ? '' : '<button class="btn" data-aksi="cek">' + ic('ulang') + 'Cek status</button>') + '</section>';
      } else {
        bagianRakit = '<section class="kartu rakit">' + ic('film', 'besar kuning') + '<h3>' + (lengkap ? 'Siap dirakit jadi video' : 'Lengkapi gambar & suara dulu') + '</h3>' +
          '<p class="meta">' + d.scenes.length + ' scene · ±' + Math.round(dur) + ' detik · 9:16 portrait · ' + ((Sesi.boot && Sesi.boot.setting.VIDEO_PROVIDER) || 'creatomate') + '</p>' +
          (lengkap ? '<button class="btn merah raksasa" data-aksi="rakit">Rakit Video 🎬</button>' : '<button class="btn utama" data-aksi="lengkapi" ' + (live ? 'disabled' : '') + '>' + ic('kilau') + 'Buat ' + (d.siap.total - d.siap.gambar) + ' gambar & ' + (d.siap.total - d.siap.suara) + ' suara</button>') + '</section>';
      }
      ctx.el.innerHTML = '<div class="kepala-hal"><div><h2>Scene Assets & Audio</h2><p class="meta">Periksa visual 9:16 dan suara AI sebelum dirakit.</p></div><span class="pil besar">' + esc(pj.title) + '</span></div>' +
        (live && live.step !== 5 ? '<div class="catatan warn">' + ic('muat', 'putar') + '<span>' + esc(live.pesan) + '</span></div>' : '') +
        '<div class="preview-grid"><div class="scene-list">' + d.scenes.map(function (s) {
          var siap = s.gambar && s.audio;
          return '<article class="scene-aset" data-no="' + s.no + '"><div class="aset-gambar">' + (s.gambar ? '<img src="' + Drive.thumb(s.gambar, 400) + '" alt="Scene ' + s.no + '" loading="lazy" referrerpolicy="no-referrer">' : '<div class="kosong-thumb">' + ic('gambar') + '</div>') +
            '<span class="no">' + s.no + '</span><button class="btn mini" data-aksi="gambar" data-sibuk="…">' + ic('ulang') + (s.gambar ? 'Ulang' : 'Buat') + '</button></div>' +
            '<div class="aset-isi"><div class="aset-k"><span class="kuning label-kecil">' + esc(s.label || 'SCENE') + ' · SCENE ' + ('0' + s.no).slice(-2) + '</span>' + (siap ? '<span class="lencana ok">Siap</span>' : '<span class="lencana draft">Belum lengkap</span>') + '</div>' +
            '<p class="kutip">"' + esc(s.narasi) + '"</p>' + pemutarHtml(s.audio, s.audioDetik, '<button class="aksi-teks oranye" data-aksi="suara" data-sibuk="Membuat…">' + ic('suara') + (s.audio ? 'Ulang Audio' : 'Buat Audio') + '</button>') + '</div></article>';
        }).join('') + '</div><div class="rakit-kolom">' + bagianRakit + (pj.folderUrl ? '<a class="tautan" href="' + esc(pj.folderUrl) + '" target="_blank" rel="noopener">' + ic('folder') + 'Buka folder Drive proyek</a>' : '') + '</div></div>';
      ctx.el.addEventListener('click', function (e) {
        var p = e.target.closest('[data-putar]'); if (p) { Pemutar.toggle(p, p.dataset.putar); return; }
        var b = e.target.closest('[data-aksi]'); if (!b) return;
        var a = b.dataset.aksi, no = b.closest('[data-no]') && +b.closest('[data-no]').dataset.no;
        if (a === 'gambar' || a === 'suara') UI.sibuk(b, function () {
          return T(a === 'gambar' ? 'pipe.gambar' : 'pipe.suara', { project_id: id, scene_no: no }, { sesudah: [['proj.get', { id: id }]] }).then(function () { UI.toast((a === 'gambar' ? 'Gambar' : 'Suara') + ' scene ' + no + ' diperbarui.', 'ok'); Router.segarkanDiam(); }, function (er) { UI.toast(er.message, 'bad'); });
        });
        if (a === 'lengkapi') Pipa.proses(id, 3, 4);
        if (a === 'rakit') { if (pj.status === 'done') UI.konfirmasi('Rakit ulang video? Video lama tetap ada di Drive.', { ok: 'Rakit ulang' }).then(function (y) { if (y) Pipa.proses(id, 5, 5); }); else Pipa.proses(id, 5, 5); }
        if (a === 'cek') Pipa.lanjutkan({ id: id, status: 'processing', stage: 4 });
        if (a === 'salinLink') UI.salin(pj.video_file_id ? Drive.lihat(pj.video_file_id) : pj.video_url, 'Link video');
      });
    });
  }
});

/* ====================== STATUS PIPELINE ====================== */
var LANGKAH = [[1, 'Ambil & Analisis'], [2, 'Tulis Narasi'], [3, 'Generate Gambar'], [4, 'Generate Suara'], [5, 'Rakit Video']];
Router.daftar('pipeline', {
  menu: 'proyek', judul: function (r) { var d = r.arg && Data.intip('proj.get', { id: r.arg }); return d ? 'Pipeline — ' + d.proyek.title : 'Pipeline Status'; },
  muat: function (r) { return r.arg ? [['proj.get', { id: r.arg }]] : []; },
  render: function (ctx) {
    var id = ctx.arg; if (!id) { Router.ke('#/proyek'); return; }
    return Q('proj.get', { id: id }).then(function (d) {
      if (ctx.basi()) return;
      var pj = d.proyek, live = Pipa.jalan[id], prov = pj.render_provider || ((Sesi.boot && Sesi.boot.setting.VIDEO_PROVIDER) || 'creatomate');
      Shell.aktifkan('proyek', 'Pipeline — ' + pj.title);
      var badge = { 1: pj.mode === 'link' ? 'AI teks' : 'Ide kreator', 2: 'AI teks', 3: 'Gemini Image', 4: 'ElevenLabs', 5: prov.charAt(0).toUpperCase() + prov.slice(1) };
      var status = function (n) {
        if (live && live.step === n) return 'proses';
        if (pj.status === 'error' && pj.error_step === n) return 'error';
        if (n === 5) return pj.status === 'done' ? 'selesai' : pj.status === 'processing' && pj.render_id && pj.stage >= 4 ? 'proses' : 'tunggu';
        if (pj.stage >= n) return 'selesai';
        if ((n === 3 && d.siap.gambar) || (n === 4 && d.siap.suara)) return 'sebagian';
        return 'tunggu';
      };
      var jml = LANGKAH.filter(function (l) { return status(l[0]) === 'selesai'; }).length;
      var thumb = d.scenes.filter(function (s) { return s.gambar; })[0];
      ctx.el.innerHTML = '<div class="pipa-grid"><div><div class="kepala-hal"><div><h2>Automated Render Pipeline</h2><p class="meta">Log eksekusi 5 tahap perakitan video 9:16.</p></div><span class="pil besar">' + ic('kilat') + jml + ' dari 5 tahap</span></div><ol class="garis-waktu">' +
        LANGKAH.map(function (l) {
          var n = l[0], st = status(n), t = pj.step_times[n], prog = '';
          var ket = st === 'selesai' ? 'Selesai' + (t && t.ms >= 1000 ? ' · ' + Fmt.durasi(t.ms) : '') : st === 'proses' ? esc((live && live.pesan) || 'Memproses…') : st === 'error' ? 'Gagal' : st === 'sebagian' ? (n === 3 ? d.siap.gambar : d.siap.suara) + '/' + d.siap.total + ' scene' : 'Menunggu';
          if (st === 'proses' && live) { var pr = n === 5 ? (live.persen || 5) : live.total ? Math.round(live.sel / live.total * 100) : 30; prog = '<div class="progres"><i style="width:' + pr + '%"></i></div>'; }
          if (st === 'sebagian') prog = '<div class="progres"><i style="width:' + Math.round((n === 3 ? d.siap.gambar : d.siap.suara) / d.siap.total * 100) + '%"></i></div>';
          return '<li class="tahap ' + st + '"><span class="simpul">' + (st === 'selesai' ? ic('cek') : st === 'error' ? ic('x') : st === 'proses' ? ic('muat', 'putar') : n) + '</span>' +
            '<div class="tahap-kartu"><div class="tahap-k"><h3>' + n + '. ' + l[1] + '</h3><span class="pil">' + badge[n] + '</span><span class="ruang"></span>' +
            lencana({ selesai: 'done', proses: 'processing', error: 'error' }[st] || 'draft').replace('Draft', st === 'sebagian' ? 'Sebagian' : 'Menunggu') + '</div>' +
            '<p class="tahap-ket ' + st + '">' + ket + '</p>' + prog +
            (st === 'error' ? '<div class="kotak-error">' + ic('awas') + '<span>' + esc(pj.error) + '</span><button class="btn merah" data-ulang="' + n + '">' + ic('ulang') + 'Ulangi dari langkah ini</button></div>' : '') + '</div></li>';
        }).join('') + '</ol>' +
        '<div class="baris-tombol">' + (pj.stage >= 2 ? '<a class="btn" href="#/skrip/' + esc(id) + '">' + ic('skrip') + 'Editor skrip</a><a class="btn" href="#/preview/' + esc(id) + '">' + ic('gambar') + 'Aset & rakit</a>' : '') +
        (!live && pj.status !== 'done' && pj.status !== 'error' ? '<button class="btn utama" data-aksi="lanjut">' + ic('play') + 'Lanjutkan</button>' : '') + '</div></div>' +
        '<aside class="kartu pratinjau-proyek"><div class="kartu-k"><h2>Project Preview</h2><span class="lencana kuning">9:16</span></div><div class="pratinjau-916">' + thumbHtml(thumb && thumb.gambar, 'penuh') + '<span class="nama">' + esc(pj.title) + '</span></div>' +
        '<div class="info-dua"><div><small>Target</small><b>TikTok / Shorts</b></div><div><small>Scene</small><b>' + d.scenes.length + ' scene</b></div><div><small>Gaya</small><b>' + esc(pj.style) + '</b></div><div><small>Mode</small><b>' + (pj.mode === 'link' ? 'Link berita' : 'Ide') + '</b></div></div>' +
        (pj.topik ? '<p class="meta">Topik: ' + esc(pj.topik) + '</p>' : '') + '</aside></div>';
      ctx.el.addEventListener('click', function (e) {
        var u = e.target.closest('[data-ulang]');
        if (u) { var n = +u.dataset.ulang; Pipa.proses(id, n, n <= 2 ? 2 : n === 5 ? 5 : 4).then(function (ok) { if (ok && n <= 2) Router.ke('#/skrip/' + id); }); }
        if (e.target.closest('[data-aksi="lanjut"]')) Pipa.lanjutkan({ id: id, status: pj.status, stage: pj.stage, error_step: pj.error_step });
      });
    });
  }
});

/* ====================== ASET ====================== */
Router.daftar('aset', {
  judul: 'Assets', menu: 'aset', muat: function () { return [['aset.list', {}]]; },
  render: function (ctx) {
    return Q('aset.list', {}).then(function (d) {
      if (ctx.basi()) return;
      ctx.el.innerHTML = '<section class="kartu"><div class="kartu-k"><h2>Video Selesai <small class="redup">' + d.video.length + '</small></h2></div>' +
        (d.video.length ? '<div class="galeri video">' + d.video.map(function (v) {
          return '<a class="galeri-item" href="#/preview/' + esc(v.id) + '"><div class="galeri-916">' + ic('video', 'besar') + '</div><b>' + esc(v.judul) + '</b><small>' + Fmt.relatif(v.updated_at) + '</small></a>';
        }).join('') + '</div>' : '<p class="meta">Belum ada video yang dirakit.</p>') + '</section>' +
        '<section class="kartu"><div class="kartu-k"><h2>Gambar Scene <small class="redup">' + d.gambar.length + '</small></h2></div>' +
        (d.gambar.length ? '<div class="galeri">' + d.gambar.map(function (g) {
          return '<a class="galeri-item" href="#/preview/' + esc(g.project_id) + '" title="' + esc(g.judul) + '"><img src="' + Drive.thumb(g.file_id, 300) + '" alt="" loading="lazy" referrerpolicy="no-referrer"><small>' + esc(g.judul) + ' · #' + g.no + '</small></a>';
        }).join('') + '</div>' : '<p class="meta">Gambar yang dibuat AI akan muncul di sini.</p>') + '</section>';
    });
  }
});

/* ====================== PENGATURAN ====================== */
Router.daftar('pengaturan', {
  judul: 'Settings — API Keys & Voice', menu: 'pengaturan', diamTidak: true,
  muat: function () { return [['pengaturan.get', {}], ['rahasia.list', {}]]; },
  render: function (ctx) {
    return Promise.all([Q('pengaturan.get', {}), Q('rahasia.list', {})]).then(function (h) {
      if (ctx.basi()) return;
      if (!h[0] || !h[1]) throw new Error('Data pengaturan tidak terbaca dari server. Tekan Coba lagi.');
      var pg = h[0], set = pg.setting, rh = h[1], tab = HST.tabSet = ctx.q.tab || HST.tabSet || 'media';
      var TAB = [['media', 'kunci', 'Layanan Media'], ['ai', 'kilau', 'Penyedia AI'], ['suara', 'suara', 'Suara'], ['video', 'film', 'Gambar & Video'], ['akun', 'gembok', 'Akun & Penyimpanan']];
      var isi = '';
      if (tab === 'media') isi = '<section class="kartu"><div class="kartu-k"><div><h2>External AI Integrations</h2><p class="meta">Kunci disimpan di Script Properties server dan hanya tampil tersamar.</p></div></div><div class="kunci-grid">' + rh.map(function (k) {
        return '<div class="kunci-kartu" data-k="' + k.kunci + '"><div class="kunci-k"><b>' + esc(k.label) + '</b>' + (k.ada ? '<span class="lencana ok">● Tersimpan</span>' : '<span class="lencana draft">Kosong</span>') + '</div><p class="meta">' + esc(k.ket) + '</p>' +
          '<div class="baris-input"><input type="password" class="input" autocomplete="off" placeholder="' + (k.ada ? esc(k.samar) + ' (isi untuk ganti)' : 'Tempel kunci API') + '"><button class="btn utama kecil" data-aksi="simpanKunci">Simpan</button></div>' +
          '<div class="baris-tombol kecil">' + (k.ada ? '<button class="btn kecil" data-aksi="ujiKunci" data-sibuk="Menguji…">' + ic('kilat') + 'Test Connection</button><button class="aksi-teks merah" data-aksi="hapusKunci">Hapus</button>' : '') + '<a class="tautan" href="' + esc(k.url) + '" target="_blank" rel="noopener">Dapatkan kunci ' + ic('luar') + '</a></div><p class="meta hasil-uji"></p></div>';
      }).join('') + '</div><p class="catatan info">' + ic('awas') + '<span>Kunci AI teks (Gemini, Groq, OpenRouter, Mistral) diatur di tab <b>Penyedia AI</b>. Bila "Gemini API Key untuk gambar" kosong, kunci Gemini dari Penyedia AI dipakai.</span></p></section>';
      if (tab === 'ai') isi = '<section class="kartu"><div class="kartu-k"><div><h2>Penyedia AI Teks</h2><p class="meta">Untuk analisis berita & penulisan narasi. Urutan = prioritas failover.</p></div></div><div id="panelAi"></div></section>';
      if (tab === 'suara') isi = '<section class="kartu"><div class="kartu-k"><div><h2>Voice Cloning & Audio</h2><p class="meta">Profil suara ElevenLabs & parameter sintesis.</p></div><span class="pil kuning">' + esc(set.VOICE_MODEL || 'eleven_multilingual_v2') + '</span></div>' +
        '<label class="lbl">Profil suara aktif</label><div class="suara-grid" id="daftarSuara"><button class="btn" data-aksi="muatSuara" data-sibuk="Memuat suara…">' + ic('ulang') + 'Muat suara dari akun ElevenLabs</button></div>' +
        '<label class="lbl" for="sVoice">ElevenLabs Voice ID</label><input class="input mono" id="sVoice" data-set="VOICE_ID" value="' + esc(set.VOICE_ID) + '" placeholder="mis. 21m00Tcm4TlvDq8ikWAM">' +
        '<label class="lbl" for="sModel">Model TTS</label><select class="input" id="sModel" data-set="VOICE_MODEL">' + ['eleven_multilingual_v2', 'eleven_v3', 'eleven_flash_v2_5', 'eleven_turbo_v2_5'].map(function (m) { return '<option' + (set.VOICE_MODEL === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
        [['VOICE_STABILITY', 'Stability'], ['VOICE_SIMILARITY', 'Similarity Boost'], ['VOICE_STYLE', 'Style Exaggeration']].map(function (x) {
          var v = Math.round((+set[x[0]] || 0) * 100);
          return '<div class="slider"><div class="slider-k"><span>' + x[1] + '</span><b class="kuning" data-nilai="' + x[0] + '">' + v + '%</b></div><input type="range" min="0" max="100" value="' + v + '" data-set="' + x[0] + '" data-skala="100"></div>';
        }).join('') +
        '<div class="baris-tombol"><button class="btn utama" data-aksi="simpanSet">Simpan pengaturan suara</button><button class="btn biru" data-aksi="sampel" data-sibuk="Membuat sampel…">' + ic('play') + 'Test Voice Sample</button><span id="hasilSampel"></span></div></section>';
      if (tab === 'video') isi = '<section class="kartu"><h2>Gambar</h2><label class="lbl">Model gambar Gemini</label><input class="input mono" data-set="IMG_MODEL" value="' + esc(set.IMG_MODEL) + '">' +
        '<label class="lbl">Gaya visual untuk semua gambar</label><textarea rows="3" data-set="IMG_GAYA">' + esc(set.IMG_GAYA) + '</textarea>' +
        '<h2 class="sela">Perakitan Video</h2><label class="lbl">Penyedia</label><div class="chips">' + ['creatomate', 'shotstack'].map(function (p) { return '<button class="chip besar' + (set.VIDEO_PROVIDER === p ? ' aktif' : '') + '" data-pilih="VIDEO_PROVIDER" data-v="' + p + '">' + p.charAt(0).toUpperCase() + p.slice(1) + '</button>'; }).join('') + '</div>' +
        '<label class="lbl">Lingkungan Shotstack</label><div class="chips">' + [['stage', 'Stage (uji, ada watermark)'], ['v1', 'Produksi']].map(function (p) { return '<button class="chip' + (set.SHOTSTACK_ENV === p[0] ? ' aktif' : '') + '" data-pilih="SHOTSTACK_ENV" data-v="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<label class="lbl">Teks narasi di video (subtitle)</label><div class="chips">' + [['on', 'Tampilkan'], ['off', 'Sembunyikan']].map(function (p) { return '<button class="chip' + (set.SUBTITLE === p[0] ? ' aktif' : '') + '" data-pilih="SUBTITLE" data-v="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<h2 class="sela">Bawaan Proyek Baru</h2><label class="lbl">Gaya humor</label><div class="chips">' + ['Sarkastik', 'Absurd', 'Edukatif-Lucu'].map(function (p) { return '<button class="chip' + (set.GAYA_DEFAULT === p ? ' aktif' : '') + '" data-pilih="GAYA_DEFAULT" data-v="' + p + '">' + p + '</button>'; }).join('') + '</div>' +
        '<label class="lbl">Durasi</label><div class="chips">' + ['30', '60', '90'].map(function (p) { return '<button class="chip' + (set.DURASI_DEFAULT === p ? ' aktif' : '') + '" data-pilih="DURASI_DEFAULT" data-v="' + p + '">' + p + ' dtk</button>'; }).join('') + '</div>' +
        '<div class="baris-tombol"><button class="btn utama" data-aksi="simpanSet">Simpan</button></div></section>';
      if (tab === 'akun') isi = '<div class="dua-kolom"><section class="kartu"><div class="kartu-k"><h2>Google Workspace Storage</h2>' + ic('awan', 'kuning') + '</div>' +
        '<label class="lbl">Google Sheets Database</label><div class="baris-input"><input class="input mono" readonly value="' + esc(pg.sheetId) + '"><a class="btn kecil" href="' + esc(pg.sheetUrl) + '" target="_blank" rel="noopener">Buka ' + ic('luar') + '</a></div>' +
        '<label class="lbl">Folder Drive</label><div class="baris-input"><input class="input mono" readonly value="/Motion AI Studio/"><a class="btn kecil" href="' + esc(pg.folderUrl) + '" target="_blank" rel="noopener">Buka ' + ic('luar') + '</a></div>' +
        '<div class="status-kotak ' + (pg.pemicu > 0 ? 'ok' : 'warn') + '"><small>Pemicu berkala & LockService</small><b>' + (pg.pemicu > 0 ? '● Sehat · pemicu 5 menit aktif' : pg.pemicu < 0 ? '● Izin pemicu belum diberikan — jalankan pasangPemicu di Apps Script lalu izinkan' : '● Pemicu belum aktif — jalankan pasangPemicu di Apps Script') + '</b><small>Server v' + esc(pg.versi) + ' · respons terakhir ' + API.lastMs + ' ms</small></div></section>' +
        '<section class="kartu"><h2>Akun</h2><label class="lbl">Nama kreator</label><div class="baris-input"><input class="input" data-set="NAMA_KREATOR" value="' + esc(set.NAMA_KREATOR) + '"><button class="btn kecil utama" data-aksi="simpanSet">Simpan</button></div>' +
        '<h3 class="sela">Ganti sandi akses</h3><input class="input" type="password" id="sLama" placeholder="Sandi lama" autocomplete="current-password"><input class="input" type="password" id="sBaru" placeholder="Sandi baru (min. 8, huruf + angka)" autocomplete="new-password">' +
        '<div class="baris-tombol"><button class="btn" data-aksi="gantiSandi">' + ic('gembok') + 'Ganti sandi</button><button class="btn merah-garis" data-aksi="keluarSemua">' + ic('keluar') + 'Keluarkan semua perangkat</button></div></section></div>';
      ctx.el.innerHTML = '<nav class="tab-set">' + TAB.map(function (t) { return '<a href="#/pengaturan?tab=' + t[0] + '" class="' + (tab === t[0] ? 'aktif' : '') + '">' + ic(t[1]) + t[2] + '</a>'; }).join('') + '</nav>' + isi;
      var ubah = {};
      if (tab === 'ai') ctx.nanti(function () {
        AiSetup.pasang($('#panelAi'), {
          api: function (aksi, data) { return API.panggil(aksi, data, { lengkap: true }).then(function (r) { if (/ai\.(kunci|simpan|hapus)/.test(aksi)) Data.setelahTulis(); return { success: true, data: r.data, message: r.pesan || '' }; }, function (e) { return { success: false, message: e.message }; }); },
          toast: UI.toast, konfirmasi: UI.konfirmasi,
          panel: function (o) { return UI.panel(o); },
          ikon: function (n) { return ic({ naik: 'naik', turun: 'turun', uji: 'kilat', ubah: 'pensil', hapus: 'hapus', tambah: 'tambah', muat: 'ulang', tautan: 'luar', info: 'awas' }[n]); },
          saatBerubah: function () { Q('app.boot', {}, { paksa: true }).then(function (b) { Sesi.terapkanBoot(b); }); }
        });
      });
      ctx.el.addEventListener('input', function (e) {
        var k = e.target.dataset.set; if (!k) return;
        ubah[k] = e.target.dataset.skala ? (e.target.value / 100).toFixed(2) : e.target.value;
        var n = ctx.el.querySelector('[data-nilai="' + k + '"]'); if (n) n.textContent = e.target.value + '%';
      });
      var simpan = function (btn) { if (!Object.keys(ubah).length) { UI.toast('Tidak ada perubahan.', 'info'); return; }
        var kirim = ubah; ubah = {};
        var jalan = function () { return T('pengaturan.simpan', { setting: kirim }, { sesudah: [['pengaturan.get', {}], ['app.boot', {}]] }).then(function (r, x) { UI.toast(r.pesan, 'ok'); var b = Data.intip('app.boot', {}); if (b) Sesi.terapkanBoot(b); }, function (er) { UI.toast(er.message, 'bad'); }); };
        return btn ? UI.sibuk(btn, jalan) : jalan(); };
      ctx.el.addEventListener('click', function (e) {
        var pil = e.target.closest('[data-pilih]');
        if (pil) { ubah[pil.dataset.pilih] = pil.dataset.v; $$('[data-pilih="' + pil.dataset.pilih + '"]', ctx.el).forEach(function (x) { x.classList.toggle('aktif', x === pil); }); return; }
        var sv = e.target.closest('[data-voice]');
        if (sv) { $('#sVoice').value = sv.dataset.voice; ubah.VOICE_ID = sv.dataset.voice; $$('[data-voice]', ctx.el).forEach(function (x) { x.classList.toggle('aktif', x === sv); }); return; }
        var b = e.target.closest('[data-aksi]'); if (!b) return;
        var a = b.dataset.aksi, kk = b.closest('[data-k]'), kunci = kk && kk.dataset.k;
        if (a === 'simpanSet') simpan(b);
        if (a === 'simpanKunci') { var inp = $('input', kk), v = inp.value.trim(); if (!v) { UI.toast('Tempel kuncinya dulu.', 'warn'); inp.focus(); return; }
          UI.sibuk(b, function () { return T('rahasia.simpan', { kunci: kunci, nilai: v }, { sesudah: [['rahasia.list', {}], ['app.boot', {}]] }).then(function (r) { inp.value = ''; UI.toast(r.pesan, 'ok'); Sesi.terapkanBoot(Data.intip('app.boot', {}) || Sesi.boot); Router.tampilkan(true); }, function (er) { UI.toast(er.message, 'bad'); }); }); }
        if (a === 'hapusKunci') UI.konfirmasi('Hapus kunci ini dari server?', { bahaya: true, ok: 'Hapus' }).then(function (y) { if (y) T('rahasia.simpan', { kunci: kunci, nilai: '__HAPUS__' }, { sesudah: [['rahasia.list', {}], ['app.boot', {}]] }).then(function () { Sesi.terapkanBoot(Data.intip('app.boot', {}) || Sesi.boot); Router.tampilkan(true); }); });
        if (a === 'ujiKunci') UI.sibuk(b, function () { var h = $('.hasil-uji', kk); return T('media.uji', { jenis: kunci }).then(function (r) { h.className = 'meta hasil-uji hijau'; h.textContent = '✓ ' + r.pesan + ' (' + r.ms + ' ms)'; }, function (er) { h.className = 'meta hasil-uji merah'; h.textContent = '✗ ' + er.message; }); });
        if (a === 'muatSuara') UI.sibuk(b, function () { return T('suara.daftar', {}).then(function (list) {
          $('#daftarSuara').innerHTML = list.slice(0, 12).map(function (v) { return '<button class="suara-kartu' + (v.id === ($('#sVoice').value || set.VOICE_ID) ? ' aktif' : '') + '" data-voice="' + esc(v.id) + '">' + ic(v.kategori === 'cloned' ? 'orang' : 'suara') + '<b>' + esc(v.nama) + '</b><small>' + esc(v.kategori === 'cloned' ? 'Kloning · ' : '') + esc(v.ket || v.kategori) + '</small></button>'; }).join('') || '<p class="meta">Tidak ada suara di akun.</p>';
        }, function (er) { UI.toast(er.message, 'bad'); }); });
        if (a === 'sampel') UI.sibuk(b, function () { return (Object.keys(ubah).length ? simpan() : Promise.resolve()).then(function () { return T('suara.sampel', { teks: 'Halo! Ini contoh suara narasi untuk video Motion AI Studio. Siap bikin konten viral?' }); }).then(function (r) {
          $('#hasilSampel').innerHTML = pemutarHtml(r.dataUrl, r.detik); Pemutar.toggle($('#hasilSampel [data-putar]'), r.dataUrl);
        }, function (er) { UI.toast(er.message, 'bad'); }); });
        if (a === 'gantiSandi') T('auth.ganti', { lama: $('#sLama').value, baru: $('#sBaru').value }).then(function (r) { API.token = r.token; Sesi.simpanToken(r.token); UI.toast(r.pesan, 'ok'); $('#sLama').value = $('#sBaru').value = ''; }, function (er) { UI.toast(er.message, 'bad'); });
        if (a === 'keluarSemua') UI.konfirmasi('Keluarkan semua perangkat, termasuk perangkat ini?', { bahaya: true, ok: 'Keluarkan' }).then(function (y) { if (y) T('auth.keluarSemua', {}).then(function () { Sesi.hapus(); Shell.layarMasuk('Semua perangkat telah dikeluarkan.'); }); });
      });
      ctx.el.addEventListener('click', function (e) { var p = e.target.closest('[data-putar]'); if (p) Pemutar.toggle(p, p.dataset.putar); });
    });
  }
});

/* =========================== MULAI =========================== */
function mulai() {
  if (!CFG.GAS_API_URL || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$|^http:\/\/(localhost|127\.0\.0\.1)/.test(CFG.GAS_API_URL)) { Shell.layarKonfig(); return; }
  Sesi.muatToken(); API.hangatkan('buka');
  $('#formMasuk').addEventListener('submit', function (e) {
    e.preventDefault(); var btn = $('#btnMasuk'), s = $('#inSandi').value;
    if (!s) return;
    UI.sibuk(btn, function () {
      return Sesi.masuk(s).then(function () { $('#inSandi').value = ''; Shell.tampilApp(); Router.tampilkan(); idle(); }, function (er) { $('#masukPesan').hidden = false; $('#masukPesan').textContent = er.message; });
    });
  });
  $('#btnKeluar').onclick = function () { Sesi.hapus(); Shell.layarMasuk('Anda sudah keluar.'); };
  window.addEventListener('hashchange', function () { if (Sesi.ada()) Router.tampilkan(); });
  $('#cariGlobal').addEventListener('input', debounce(function (e) { HST.cari = e.target.value.trim(); var id = Router.parse().id; if (id === 'dashboard' || id === 'proyek') Router.segarkanDiam(); else if (HST.cari) Router.ke('#/proyek'); }, 200));
  $('#btnLonceng').onclick = function () { HST.filter = 'semua'; var d = Data.intip('dash.data', {}); var e = d && d.proyek.find(function (p) { return p.status === 'error'; }); if (e) HST.filter = 'error'; Router.ke('#/proyek'); };
  // prefetch niat: kursor/jari mendekati menu → ambil data halaman tujuan lebih dulu
  var niat = {};
  ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a || !Sesi.ada()) return;
      var h = a.getAttribute('href'); if (Date.now() - (niat[h] || 0) < 30000) return; niat[h] = Date.now();
      var save = location.hash; var r = (function () { var x = h.replace(/^#\/?/, ''), i = x.indexOf('?'), p = (i > -1 ? x.slice(0, i) : x).split('/'); return { id: p[0], arg: decodeURIComponent(p[1] || ''), q: {} }; })();
      var d = Halaman[r.id]; if (d && d.muat) Data.prefetch(d.muat(r), true);
    }, { passive: true });
  });
  if (!Sesi.ada()) { Shell.layarMasuk(); return; }
  Shell.tampilApp();
  var bootLama = Sesi.bootTersimpan();
  Data.pulihkanSesi();
  if (bootLama) {                                                   // F5: 0 menunggu — tampilkan dari boot & cache tersimpan
    Sesi.terapkanBoot(bootLama); Router.tampilkan();
    API.panggil('app.boot', {}, { diam: true }).then(function (b) { if (hashData(b) !== hashData(bootLama)) Sesi.terapkanBoot(b); }).catch(function () { });
  } else {
    Q('app.boot', {}).then(function (b) { Sesi.terapkanBoot(b); }, function () { });   // tergabung 1 batch dengan data halaman
    Router.tampilkan();
  }
  idle();
}
function idle() { Data.prefetch([['dash.data', {}], ['aset.list', {}]]); }
document.addEventListener('DOMContentLoaded', mulai);
