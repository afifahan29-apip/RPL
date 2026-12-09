/* =====================================================================
   HUNARA - prototype front-end (tugas RPL)
   Data disimpan di MySQL lewat API PHP (folder api/). Dijalankan lewat XAMPP.
   ===================================================================== */
// Ganti tiga data ini dengan alamat dan kontak HUNARA yang asli
const KONTAK = {
  alamat: 'Jl. Raya Tengah, Kelurahan Gedong, Kecamatan Pasar Rebo, Jakarta Timur 13760 (Dekat UNINDRA Kampus B)',
  whatsapp: '0812-3456-7890',
  instagram: '@hunara.id',
};
const IDLE_MS = 15 * 60 * 1000;
const API = 'api/'; // folder backend PHP: htdocs/hunara/api/
// Data TIDAK lagi disimpan di browser. Semua data datang dari MySQL lewat API PHP.
let db = { rooms: [], apps: [], residents: [], payments: [] };
let USERS = []; // akun yang boleh dilihat user yang sedang login (tanpa password)
let session = null,
  csrf = '';
let flash = '',
  picked = '',
  reportTab = 'pengajuan',
  reportMonth = '',
  idleTimer;

/* ---------- Bantuan ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const me = () => USERS.find((u) => u.username === session);
const who = (u) => USERS.find((x) => x.username === u);
const active = () => db.residents.filter((r) => r.status === 'Aktif');
const occ = (no) => {
  const r = room(no);
  return r ? r.terisi : 0;
}; // jumlah terisi dihitung server (v_status_kamar)
const room = (no) => db.rooms.find((r) => r.no === no);
const roomStatus = (r) => (occ(r.no) >= r.cap ? 'Terisi' : 'Tersedia'); // FR-06, FR-12
const openRooms = () => db.rooms.filter((r) => roomStatus(r) === 'Tersedia');
const today = () => new Date().toLocaleDateString('en-CA');
const tgl = (d) =>
  d
    ? new Date(d + 'T00:00').toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '-';
const bln = (m) =>
  new Date(m + '-01T00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const rp = (n) => 'Rp' + Number(n).toLocaleString('id-ID');
const tag = (s) => `<span class="tag t-${s.replace(/ /g, '-')}">${s}</span>`;
const table = (head, rows, empty = 'Belum ada data.') =>
  `<div class="tablewrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="muted">${empty}</td></tr>`}</tbody></table></div>`;
const kv = (k, v) => `<div class="kv"><span>${k}</span><span>${v}</span></div>`;
const act = (label, name, arg, cls = 'outline') =>
  `<button type="button" class="btn sm ${cls}" data-act="${name}" data-arg="${arg}">${label}</button>`;
const options = (list, sel) =>
  list.map((v) => `<option ${v === sel ? 'selected' : ''}>${v}</option>`).join('');
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.style.display = 'none'), 3200);
}
const go = (h) => {
  if (location.hash === h) loadData().then(render);
  else location.hash = h;
};

/* ---------- Komunikasi dengan server (API PHP + MySQL) ---------- */
async function api(file, data, method = 'POST') {
  try {
    const opt = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (method === 'POST') {
      opt.headers['Content-Type'] = 'application/json';
      opt.headers['X-CSRF-Token'] = csrf;
      opt.body = JSON.stringify(data || {});
    }
    const res = await fetch(API + file, opt);
    const out = await res.json().catch(() => ({ ok: false, error: 'Respons server tidak valid.' }));
    out.status = res.status;
    if (res.status === 401 && session && file !== 'login.php' && file !== 'logout.php')
      expired(method === 'POST');
    return out;
  } catch (e) {
    return {
      ok: false,
      status: 0,
      error: 'Tidak bisa terhubung ke server. Pastikan Apache dan MySQL di XAMPP sudah menyala.',
    };
  }
}
function expired(redirect) {
  session = null;
  USERS = [];
  csrf = '';
  picked = '';
  flash = 'Sesimu berakhir karena lama nggak ada aktivitas. Masuk lagi, ya.';
  clearTimeout(idleTimer);
  if (redirect) go('#/masuk');
} // untuk GET, halaman yang sedang dimuat yang mengarahkan ke login
async function loadData() {
  const loggedIn = !!session;
  let r = await api(loggedIn ? 'data.php' : 'rooms.php', null, 'GET');
  if (!r.ok && loggedIn) r = await api('rooms.php', null, 'GET'); // sesi di server sudah habis, tampilkan data umum
  if (r.ok) {
    db = {
      rooms: r.rooms || [],
      apps: r.apps || [],
      residents: r.residents || [],
      payments: r.payments || [],
    };
    USERS = r.users || [];
  } else toast(r.error || 'Gagal memuat data dari server.');
}
async function boot() {
  const m = await api('me.php', null, 'GET');
  if (m.ok && m.user) {
    session = m.user.username;
    csrf = m.csrf;
  }
  await loadData();
  resetIdle();
  render();
}
const brand = (tone = '', sub = 'Hunian Asrama Mahasiswa UNINDRA') =>
  `<a class="brand ${tone}" href="#/"><span class="mark"><img src="logo.png" alt="Logo HUNARA"></span><span><b>HUNARA</b><small>${sub}</small></span></a>`;

/* ---------- Halaman umum (layar U01 - U03) ---------- */
const publicNav = (page) =>
  `<div class="topnav">${brand()}<nav>${[
    ['', 'Beranda'],
    ['tentang', 'Tentang HUNARA'],
    ['kamar', 'Info Kamar'],
  ]
    .map(([p, l]) => `<a href="#/${p}" class="${page === p ? 'on' : ''}">${l}</a>`)
    .join(
      '',
    )}</nav>${me() ? `<a class="btn navy" href="#/${me().role === 'admin' ? 'admin' : 'mhs'}">Dashboard</a>` : '<a class="btn navy" href="#/masuk">Masuk</a>'}</div>`;
const board = () =>
  `<div class="board"><h2>Papan kamar hari ini</h2>${['A', 'B']
    .map(
      (b) =>
        `<div class="label">Blok ${b}</div><div class="blok">${db.rooms
          .filter((r) => r.no.startsWith(b))
          .map((r) => {
            const o = occ(r.no),
              full = o >= r.cap;
            return `<div class="door ${full ? 'full' : ''}"><b>${esc(r.no)}</b><div class="beds" role="img" aria-label="${o} dari ${r.cap} terisi">${Array.from({ length: r.cap }, (_, i) => `<i class="${i < o ? 'used' : ''}"></i>`).join('')}</div><span>${full ? 'Penuh' : 'Sisa ' + (r.cap - o)}</span></div>`;
          })
          .join('')}</div>`,
    )
    .join('')}<p>Kotak emas artinya kasurnya udah ada yang isi.</p></div>`;
const lines = (a) =>
  `<div class="list">${a.map(([h, d]) => `<div><h3>${h}</h3><p>${d}</p></div>`).join('')}</div>`;
const split = (cls, title, intro, body, extra = '', id = '') =>
  `<section class="band ${cls}" ${id ? `id="${id}"` : ''}><div class="split"><div><h2>${title}</h2>${intro ? `<p class="muted">${intro}</p>` : ''}${extra}</div><div>${body}</div></div></section>`;
const footer = () => `<footer><div class="foot">
<div><h3 class="name">HUNARA</h3><p>Hunian Asrama Mahasiswa UNINDRA, khusus untuk mahasiswa aktif Teknik Informatika Universitas Indraprasta PGRI</p></div>
<div><h3>Lokasi</h3><p>${KONTAK.alamat}</p></div>
<div><h3>Hubungi kami</h3><p>WhatsApp: ${KONTAK.whatsapp}</p><p>Instagram: ${KONTAK.instagram}</p></div>
<div><h3>Jam operasional admin</h3><p class="jam">09.00 - 17.00 WIB</p></div></div>
<p class="copy">HUNARA 2026 by AISFIRA | All Rights Reserved</p></footer>`;
const publicPage = (page, body) => publicNav(page) + body + footer();

function home() {
  return publicPage(
    '',
    `<section class="band hero"><div><h1>HUNARA</h1><p>Cek info kamar, ajukan hunian, sampai pantau urusan asrama mahasiswa Teknik Informatika UNINDRA, semuanya jadi lebih gampang lewat HUNARA.</p><div class="row"><a class="btn" href="#/kamar">Lihat kamar</a><a class="btn plain" href="#/masuk">Masuk</a><button class="btn text" data-act="scroll" data-arg="kenalan">Kenali HUNARA</button></div></div>${board()}</section>
${split(
  'tint',
  'Buat siapa HUNARA?',
  'Khusus mahasiswa Program Studi Teknik Informatika Universitas Indraprasta PGRI.',
  lines([
    ['Rumahmu jauh', 'Capek PP kejauhan? Tinggal di sekitar kampus bisa jadi pilihan.'],
    ['Kuliah sampai malam', 'Cocok buat kelas ekstensi atau karyawan yang kelasnya kelar malam.'],
    [
      'Mau lebih praktis',
      'Mahasiswa reguler juga boleh tinggal di sini biar lebih nyaman dan gampang.',
    ],
  ]),
  '',
  'kenalan',
)}
<section class="band"><h2>Cara mengajukan kamar</h2><ol class="steps">${[
      ['Masuk', 'Pakai akun mahasiswa kamu yang sudah terdaftar.'],
      ['Pilih kamar', 'Pilih kamar yang statusnya masih tersedia.'],
      ['Isi formulir', 'Lengkapi datamu, terus kirim pengajuannya.'],
      ['Tunggu keputusan', 'Admin cek dulu, lalu menyetujui atau menolak.'],
    ]
      .map(([a, b]) => `<li><h3>${a}</h3><p class="muted">${b}</p></li>`)
      .join('')}</ol></section>
${split(
  'tint',
  'Kamar yang masih ada tempat',
  'Ini beberapa pilihannya. Daftar lengkapnya ada di halaman Info Kamar, ya.',
  '<div class="list kamar">' +
    openRooms()
      .slice(0, 4)
      .map(
        (r) =>
          `<div><h3>${esc(r.no)}</h3><span>${esc(r.fac)}</span><b>Sisa ${r.cap - occ(r.no)} dari ${r.cap}</b><span>${act('Ajukan', 'apply', esc(r.no), 'plain')}</span></div>`,
      )
      .join('') +
    '</div>',
  '<a class="btn" href="#/kamar">Lihat semua kamar</a>',
)}
${split(
  '',
  'Sebelum kamu mengajukan',
  'Aturan singkat biar prosesnya lancar.',
  lines([
    [
      'Akun terdaftar',
      'Cuma mahasiswa Teknik Informatika dengan akun terdaftar yang bisa mengajukan.',
    ],
    ['Kamar tersedia', 'Pengajuan cuma bisa dikirim buat kamar yang masih tersedia.'],
    ['Diperiksa Admin', 'Kamu resmi jadi pengHUNARA setelah pengajuanmu disetujui.'],
    ['Sesuai kapasitas', 'Kalau kamarnya sudah penuh, belum bisa tambah orang lagi.'],
  ]),
)}
${split(
  'tint',
  'Yang sering ditanyakan',
  '',
  lines([
    [
      'Harus login dulu?',
      'Lihat info asrama dan kamar nggak perlu login. Login baru dibutuhkan pas mau mengajukan.',
    ],
    ['Cek hasil di mana?', 'Setelah masuk, buka menu Status Pengajuan.'],
    [
      'Bayarnya gimana?',
      'Pembayaran sewa dicatat dan diverifikasi Admin. Statusnya bisa kamu cek di menu Status Pembayaran.',
    ],
    [
      'Datanya aman?',
      'Di aplikasi, tiap mahasiswa cuma ditampilkan data akun dan huniannya sendiri.',
    ],
  ]),
)}
<div class="cta"><div class="row between"><h2>Sudah punya akun? Yuk, pilih kamarmu.</h2><a class="btn gold" href="#/masuk">Masuk ke HUNARA</a></div></div>`,
  );
}

const aboutPage = () =>
  publicPage(
    'tentang',
    `<div class="page"><h1>Tentang HUNARA</h1><p class="muted">Asrama mahasiswa Teknik Informatika Universitas Indraprasta PGRI, dengan administrasi yang dikelola terpusat lewat web.</p>
<div class="three">${[
      [
        'Siapa yang bisa tinggal?',
        'Khusus mahasiswa aktif Program Studi Teknik Informatika UNINDRA yang punya akun terdaftar.',
      ],
      [
        'Buat siapa asrama ini?',
        'Mahasiswa yang rumahnya jauh, kelas ekstensi/karyawan, juga mahasiswa reguler yang memilih tinggal di asrama.',
      ],
      [
        'Ada layanan apa aja?',
        'Info kamar, pengajuan hunian, data hunian, status pengajuan, dan status pembayaran.',
      ],
    ]
      .map(([a, b]) => `<div class="card"><h3>${a}</h3><p class="muted">${b}</p></div>`)
      .join('')}</div>
<div class="card rules-card"><h2>Ketentuan Hunian</h2><ol class="rules"><li>Pengajuan cuma bisa dilakukan untuk kamar yang berstatus tersedia.</li><li>Setiap pengajuan diperiksa dan disetujui oleh Admin/Pengelola.</li><li>Kamar yang kapasitasnya sudah penuh nggak bisa diberikan ke pengHUNARA lain.</li><li>Mahasiswa yang disetujui tercatat sebagai pengHUNARA aktif.</li></ol></div><a class="btn" href="#/kamar">Lihat Info Kamar</a></div>`,
  );
const roomCards = () =>
  `<div class="rooms">${db.rooms
    .map((r) => {
      const open = roomStatus(r) === 'Tersedia',
        u = me();
      return `<div class="card room"><div class="row between"><h3>Kamar ${esc(r.no)}</h3>${tag(roomStatus(r))}</div><p><b>Kapasitas ${r.cap} orang, Terisi ${occ(r.no)}/${r.cap}</b></p><p class="muted">${esc(r.fac)}</p>${open ? `<button class="btn ${u ? '' : 'outline'}" data-act="apply" data-arg="${esc(r.no)}">${u ? 'Ajukan Hunian' : 'Masuk untuk Mengajukan'}</button>` : '<button class="btn" disabled>Kamar Penuh</button>'}</div>`;
    })
    .join('')}</div>`;

/* ---------- Halaman masuk (U04 - U06) ---------- */
const loginPage =
  () => `<div class="login"><aside>${brand('dark', 'Hunian Mahasiswa UNINDRA')}<div><h1>Sebelum menjadi<br>pengHUNARA,</h1><p>silakan masuk menggunakan akunmu terlebih dahulu, ya!</p></div><a class="btn ghost" href="#/">Kembali ke beranda</a></aside>
<main><form class="card" data-form="login"><h2>Masuk</h2><p class="muted">Hak akses mengikuti peran akun: Admin atau Mahasiswa.</p>${flash ? `<div class="alert ${flash.includes('cocok') ? 'err' : ''}" role="alert">${flash}</div>` : ''}<label>Username<input name="username" placeholder="Masukkan username" required autocomplete="username" aria-describedby="hint"></label><p class="hint" id="hint">Mahasiswa: buat username dengan NPM Anda.</p><label>Password<input name="password" type="password" placeholder="Masukkan password" required autocomplete="current-password"></label><button class="btn full">Masuk</button></form></main></div>`;

/* ---------- Mahasiswa (M01 - M09), hanya data milik sendiri ---------- */
const myApps = () => db.apps.filter((a) => a.user === session).sort((a, b) => b.id - a.id);
const myRes = () => active().find((r) => r.user === session);
const myPays = () => {
  const ids = db.residents.filter((r) => r.user === session).map((r) => r.id);
  return db.payments
    .filter((p) => ids.includes(p.resident))
    .sort((a, b) => b.month.localeCompare(a.month));
};
const empty = (text, href, label) =>
  `<div class="card"><p>${text}</p>${href ? `<p style="margin-top:14px"><a class="btn" href="${href}">${label}</a></p>` : ''}</div>`;
const PESAN = {
  Menunggu: 'Pengajuanmu lagi dicek Admin. Ditunggu dulu, ya!',
  Disetujui: 'Yeay, pengajuanmu disetujui!',
  Ditolak:
    'Maaf, pengajuanmu belum disetujui Admin. Kamu bisa pilih kamar lain yang tersedia dan ajukan lagi.',
};
function dashMhs() {
  const a = myApps()[0],
    p = myPays()[0],
    r = myRes();
  const info = r
    ? `Kamu sekarang pengHUNARA aktif di Kamar ${esc(r.room)}.`
    : a && a.status === 'Menunggu'
      ? PESAN.Menunggu
      : 'Kamu belum punya pengajuan yang lagi diproses. Yuk, cek kamar yang masih tersedia.';
  return `<div class="welcome"><h2>Halo, ${esc(me().name.split(' ')[0])}!</h2><p>${info}</p>${r ? '<a class="btn gold" href="#/mhs/hunian">Lihat Data Hunian</a>' : '<a class="btn gold" href="#/mhs/kamar">Lihat Kamar Tersedia</a>'}</div>
 <div class="stats">${[
   ['Kamar tersedia', openRooms().length + ' kamar', 'kamar'],
   ['Status pengajuan', a ? a.status : 'Belum ada', 'status'],
   ['Status pembayaran', p ? p.status : 'Belum ada tagihan', 'bayar'],
 ]
   .map(
     ([l, v, k]) =>
       `<a class="card stat" href="#/mhs/${k}"><span class="muted">${l}</span><strong>${v}</strong><em>Lihat detail</em></a>`,
   )
   .join('')}</div>`;
}
function formPage(pick) {
  if (myRes())
    return empty(
      'Kamu sudah jadi pengHUNARA aktif, jadi nggak perlu mengajukan lagi.',
      '#/mhs/hunian',
      'Lihat Data Hunian',
    );
  if (myApps().some((a) => a.status === 'Menunggu'))
    return empty(
      'Masih ada pengajuanmu yang menunggu keputusan.',
      '#/mhs/status',
      'Lihat Statusnya',
    );
  if (!openRooms().length) return empty('Yah, semua kamar lagi penuh. Cek lagi nanti, ya.');
  const u = me();
  return `<form class="card" data-form="apply" novalidate><div class="err"></div><div class="grid2">
 <label>Nama lengkap<input value="${esc(u.name)}" readonly></label><label>NPM<input value="${u.username}" readonly></label>
 <label>Program studi<input value="Teknik Informatika" readonly><small>Diambil dari data akun</small></label><label>Kelas<select name="kelas">${options(['Reguler', 'Ekstensi / Karyawan'])}</select></label>
 <label>Kamar yang dipilih<select name="room">${openRooms()
   .map(
     (r) =>
       `<option value="${esc(r.no)}" ${r.no === pick ? 'selected' : ''}>${esc(r.no)} (${occ(r.no)} dari ${r.cap} terisi)</option>`,
   )
   .join(
     '',
   )}</select><small>Cuma menampilkan kamar yang tersedia</small></label><label>Nomor telepon<input name="phone" inputmode="tel" placeholder="Masukkan nomor telepon"></label>
 <label>Mulai hunian<input type="date" name="start" min="${today()}"></label><label>Selesai hunian<input type="date" name="end" min="${today()}"></label></div>
 <label>Alasan pengajuan<textarea name="reason" rows="3" maxlength="300" placeholder="Ceritain singkat alasanmu"></textarea></label>
 <label class="check"><input type="checkbox" name="agree">Saya menyatakan data yang diisi benar dan saya mahasiswa Teknik Informatika UNINDRA.</label>
 <div class="row"><button class="btn">Kirim Pengajuan</button><a class="btn outline" href="#/mhs/kamar">Batal</a></div></form>`;
}
function statusPage() {
  const list = myApps(),
    a = list[0];
  if (!a) return empty('Kamu belum pernah mengajukan hunian.', '#/mhs/kamar', 'Pilih Kamar');
  const tombol =
    a.status === 'Disetujui' && myRes()
      ? '<a class="btn" href="#/mhs/hunian">Lihat Data Hunian</a>'
      : a.status === 'Ditolak'
        ? '<a class="btn" href="#/mhs/kamar">Pilih Kamar Lain</a>'
        : '';
  return (
    `<div class="card"><div class="row between"><h2>Pengajuan Kamar ${esc(a.room)}</h2>${tag(a.status)}</div>${kv('Tanggal pengajuan', tgl(a.date))}${kv('Periode hunian', tgl(a.start) + ' – ' + tgl(a.end))}<div class="message ${a.status}">${PESAN[a.status]}</div>${tombol}</div>` +
    (list.length > 1
      ? '<h2>Riwayat Pengajuan</h2>' +
        table(
          ['Tanggal', 'Kamar', 'Status'],
          list.slice(1).map((x) => [tgl(x.date), esc(x.room), tag(x.status)]),
        )
      : '')
  );
}
function stayPage() {
  const r = myRes();
  if (!r)
    return empty(
      'Data hunianmu bakal muncul setelah pengajuanmu disetujui.',
      '#/mhs/status',
      'Cek Status Pengajuan',
    );
  const k = room(r.room);
  return `<div class="two"><div class="card"><h2>Hunian Saya</h2>${kv('Status pengHUNARA', tag(r.status))}${kv('Nomor kamar', esc(r.room))}${kv('Mulai hunian', tgl(r.start))}${kv('Selesai hunian', tgl(r.end))}</div><div class="card"><h2>Informasi Kamar</h2>${kv('Kapasitas', k.cap + ' orang')}${kv('Terisi', occ(k.no) + ' orang')}${kv('Fasilitas', esc(k.fac))}${kv('Status kamar', tag(roomStatus(k)))}</div></div><div><a class="btn" href="#/mhs/bayar">Lihat Status Pembayaran</a></div>`;
}
function myPayPage() {
  const l = myPays(),
    p = l[0];
  if (!p) return empty('Belum ada catatan pembayaran buat kamu.');
  return (
    `<div class="card"><div class="row between"><h2>Pembayaran ${bln(p.month)}</h2>${tag(p.status)}</div>${kv('Nominal', rp(p.amount))}${kv('Kamar', esc(p.room))}<p class="muted small">Pembayaran dicatat dan diverifikasi sama Admin.</p></div><h2>Riwayat Pembayaran</h2>` +
    table(
      ['Periode', 'Kamar', 'Nominal', 'Tanggal verifikasi', 'Status'],
      l.map((p) => [bln(p.month), esc(p.room), rp(p.amount), tgl(p.verifiedOn), tag(p.status)]),
    )
  );
}
const MHS = {
  '': ['Dashboard Mahasiswa', dashMhs],
  'kamar': [
    'Informasi Kamar',
    () =>
      '<p class="muted">Yang bisa diajukan cuma kamar berstatus Tersedia, ya.</p>' + roomCards(),
  ],
  'ajukan': ['Form Pengajuan Hunian', formPage],
  'status': ['Status Pengajuan', statusPage],
  'hunian': ['Data Hunian', stayPage],
  'bayar': ['Status Pembayaran', myPayPage],
};

/* ---------- Admin (A01 - A19) ---------- */
const resName = (id) => {
  const r = db.residents.find((x) => x.id === id);
  return r ? esc(who(r.user).name) : '-';
};
const summary = () => [
  ['Kamar tersedia', openRooms().length],
  ['Kamar terisi', db.rooms.length - openRooms().length],
  ['pengHUNARA aktif', active().length],
]; // FR-16
const count = (s) => db.apps.filter((a) => a.status === s).length;
const toolbar = (info, button = '') =>
  `<div class="row between"><span class="muted">${info}</span>${button}</div>`;
const appHead = ['Nama', 'NPM', 'Kamar', 'Tanggal', 'Status', 'Aksi'];
const appRows = (l) =>
  l.map((a) => [
    esc(who(a.user).name),
    who(a.user).username,
    esc(a.room),
    tgl(a.date),
    tag(a.status),
    a.status === 'Menunggu' ? act('Periksa', 'review', a.id, '') : '-',
  ]);
function reports() {
  const tabs = `<div class="row">${[
    ['pengajuan', 'Rekap Pengajuan'],
    ['penghunara', 'Rekap pengHUNARA'],
    ['bayar', 'Rekap Pembayaran'],
  ]
    .map(([k, l]) => act(l, 'tab', k, reportTab === k ? 'navy' : 'outline'))
    .join('')}</div>`;
  let title, body;
  if (reportTab === 'pengajuan') {
    title = `Laporan Pengajuan Hunian (per ${tgl(today())})`;
    body = table(
      ['Status pengajuan', 'Jumlah'],
      [
        ...['Menunggu', 'Disetujui', 'Ditolak'].map((s) => [tag(s), count(s)]),
        ['<b>Total pengajuan</b>', db.apps.length],
      ],
    );
  } else if (reportTab === 'penghunara') {
    title = 'Laporan pengHUNARA per Kamar';
    body =
      table(
        ['Kamar', 'Kapasitas', 'pengHUNARA aktif', 'Status'],
        db.rooms.map((r) => [esc(r.no), r.cap, occ(r.no), tag(roomStatus(r))]),
      ) +
      `<p style="margin-top:12px"><b>Total kapasitas ${db.rooms.reduce((n, r) => n + r.cap, 0)}, pengHUNARA aktif ${active().length}</b></p>`;
  } else {
    const months = [...new Set(db.payments.map((p) => p.month))].sort().reverse();
    const m = months.includes(reportMonth) ? reportMonth : months[0];
    if (!m) {
      title = 'Laporan Pembayaran';
      body = '<p class="muted">Belum ada data pembayaran.</p>';
    } else {
      const l = db.payments.filter((p) => p.month === m),
        sum = (x) => rp(x.reduce((n, p) => n + p.amount, 0));
      title = 'Laporan Pembayaran ' + bln(m);
      body =
        `<label style="max-width:240px">Pilih periode<select data-month>${months.map((x) => `<option value="${x}" ${x === m ? 'selected' : ''}>${bln(x)}</option>`).join('')}</select></label>` +
        table(
          ['Status pembayaran', 'Jumlah pengHUNARA', 'Nominal'],
          [
            ...['Lunas', 'Menunggu Verifikasi', 'Belum Dibayar'].map((s) => {
              const f = l.filter((p) => p.status === s);
              return [tag(s), f.length, sum(f)];
            }),
            ['<b>Total</b>', l.length, sum(l)],
          ],
        );
    }
  }
  return `<div class="stats">${summary()
    .map(
      ([a, b]) =>
        `<div class="card stat"><span class="muted">${a}</span><strong>${b}</strong></div>`,
    )
    .join('')}</div>${tabs}<div class="card"><h2>${title}</h2>${body}</div>`;
}
const ADMIN = {
  '': [
    'Dashboard Admin',
    () =>
      `<div class="stats">${[...summary().map((x, i) => [...x, ['kamar', 'kamar', 'penghunara'][i]]), ['Pengajuan menunggu', count('Menunggu'), 'pengajuan']].map(([a, b, k]) => `<a class="card stat" href="#/admin/${k}"><span class="muted">${a}</span><strong>${b}</strong></a>`).join('')}</div><div class="card"><h2>Pengajuan Menunggu Pemeriksaan</h2>${table(appHead, appRows(db.apps.filter((a) => a.status === 'Menunggu')), 'Aman, belum ada pengajuan yang menunggu.')}</div><div><a class="btn outline" href="#/admin/laporan">Buka Monitoring &amp; Laporan</a></div>`,
  ],
  'kamar': [
    'Manajemen Kamar',
    () =>
      toolbar(
        `${db.rooms.length} kamar, ${openRooms().length} tersedia, ${db.rooms.length - openRooms().length} terisi`,
        act('+ Tambah Kamar', 'room', '', ''),
      ) +
      table(
        ['No. kamar', 'Kapasitas', 'Terisi', 'Fasilitas', 'Status', 'Aksi'],
        db.rooms.map((r) => [
          esc(r.no),
          r.cap,
          occ(r.no),
          esc(r.fac),
          tag(roomStatus(r)),
          act('Ubah', 'room', esc(r.no), 'outline') + act('Hapus', 'delRoom', esc(r.no), 'danger'),
        ]),
      ),
  ],
  'pengajuan': [
    'Manajemen Pengajuan',
    () =>
      toolbar(
        `${db.apps.length} pengajuan, ${count('Menunggu')} menunggu, ${count('Disetujui')} disetujui, ${count('Ditolak')} ditolak`,
      ) + table(appHead, appRows([...db.apps].sort((a, b) => b.date.localeCompare(a.date)))),
  ],
  'penghunara': [
    'Manajemen pengHUNARA',
    () =>
      toolbar(
        `${active().length} pengHUNARA aktif. Status kamar otomatis mengikuti data pengHUNARA aktif.`,
      ) +
      table(
        ['Nama pengHUNARA', 'Kamar', 'Periode hunian', 'Status', 'Aksi'],
        db.residents.map((r) => [
          esc(who(r.user).name),
          esc(r.room),
          tgl(r.start) + ' – ' + tgl(r.end),
          tag(r.status),
          act('Kelola', 'resident', r.id, 'outline'),
        ]),
      ),
  ],
  'bayar': [
    'Manajemen Pembayaran',
    () =>
      toolbar(
        'Catat dan verifikasi pembayaran sewa. Riwayat tersimpan per pengHUNARA.',
        act('+ Catat Pembayaran', 'pay', '', ''),
      ) +
      table(
        ['pengHUNARA', 'Kamar', 'Periode', 'Nominal', 'Status', 'Aksi'],
        db.payments.map((p) => [
          resName(p.resident),
          esc(p.room),
          bln(p.month),
          rp(p.amount),
          tag(p.status),
          p.status === 'Menunggu Verifikasi' ? act('Verifikasi', 'verify', p.id, 'gold') : '-',
        ]),
      ),
  ],
  'laporan': ['Monitoring & Laporan', reports],
};
const NAV = {
  mhs: [
    ['', 'Dashboard'],
    ['kamar', 'Informasi Kamar'],
    ['ajukan', 'Pengajuan Hunian'],
    ['status', 'Status Pengajuan'],
    ['hunian', 'Data Hunian'],
    ['bayar', 'Status Pembayaran'],
  ],
  admin: [
    ['', 'Dashboard'],
    ['kamar', 'Manajemen Kamar'],
    ['pengajuan', 'Manajemen Pengajuan'],
    ['penghunara', 'Manajemen pengHUNARA'],
    ['bayar', 'Manajemen Pembayaran'],
    ['laporan', 'Monitoring & Laporan'],
  ],
};

/* ---------- Router + hak akses (FR-02) ---------- */
function render() {
  if ($('#modal').open) $('#modal').close();
  $('#modal').innerHTML = '';
  const [, a = '', b = ''] = location.hash.split('/');
  if (a === 'mhs' || a === 'admin') {
    const u = me(),
      admin = a === 'admin';
    if (!u) return go('#/masuk');
    if (u.role !== (admin ? 'admin' : 'mahasiswa'))
      return go(u.role === 'admin' ? '#/admin' : '#/mhs');
    const pages = admin ? ADMIN : MHS,
      key = Object.hasOwn(pages, b) ? b : '',
      [title, view] = pages[key];
    const initials = admin
      ? 'AD'
      : u.name
          .split(' ')
          .slice(0, 2)
          .map((x) => x[0])
          .join('');
    $('#root').innerHTML =
      `<div class="app"><nav class="side">${brand('dark')}${NAV[a].map(([k, l]) => `<a class="item ${k === key ? 'on' : ''}" href="#/${a}${k ? '/' + k : ''}">${l}</a>`).join('')}<button class="btn ghost" data-act="logout">Keluar (Logout)</button></nav><div class="work"><header><h1>${title}</h1><div class="who ${admin ? 'admin' : ''}"><span class="avatar">${initials}</span><span><b>${esc(u.name)}</b><small>${admin ? 'Pengelola' : 'Mahasiswa'}</small></span></div></header><div class="content">${view(picked)}</div></div></div>`;
  } else if (a === 'masuk') {
    $('#root').innerHTML = loginPage();
    flash = '';
  } else if (a === 'kamar')
    $('#root').innerHTML = publicPage(
      'kamar',
      `<div class="page"><h1>Informasi Kamar</h1><p class="muted">Cek nomor kamar, kapasitas, fasilitas, dan statusnya. Mau mengajukan? Masuk dulu, ya.</p>${roomCards()}</div>`,
    );
  else if (a === 'tentang') $('#root').innerHTML = aboutPage();
  else $('#root').innerHTML = home();
}
addEventListener('hashchange', async () => {
  await loadData();
  render();
  scrollTo({ top: 0, behavior: 'instant' });
});

/* ---------- Popup ---------- */
function popup(html) {
  const m = $('#modal');
  m.innerHTML = html;
  if (!m.open) m.showModal();
}
const form = (title, body, name, id, buttons) =>
  popup(
    `<form data-form="${name}" data-id="${id}" novalidate><h2>${title}</h2><div class="err"></div>${body}<div class="actions">${buttons}</div></form>`,
  );
const batal = (label = 'Batal') => act(label, 'close', '', 'outline');
const simpan = (label = 'Simpan', cls = '') => `<button class="btn sm ${cls}">${label}</button>`;
const fail = (msg) => {
  const box = $('#modal').open ? $('#modal .err') : $('#root .err');
  if (box) box.innerHTML = `<div class="alert err" role="alert">${msg}</div>`;
};
const done = async (msg) => {
  await loadData();
  render();
  toast(msg);
};

/* ---------- Aksi tombol ---------- */
const ACTIONS = {
  scroll: (id) => document.getElementById(id).scrollIntoView(),
  close: () => $('#modal').close(),
  logout: () => logout(''),
  tab: (k) => {
    reportTab = k;
    render();
  },
  go: (h) => {
    $('#modal').close();
    go(h);
  },
  apply: (no) => {
    if (!me()) {
      flash = 'Masuk dulu yuk buat mengajukan kamar.';
      picked = no;
      return go('#/masuk');
    }
    if (me().role !== 'mahasiswa') return toast('Pengajuan cuma bisa pakai akun mahasiswa, ya.');
    picked = no;
    go('#/mhs/ajukan');
  },
  room: (no) => {
    const r = room(no) || { no: '', cap: '', fac: '' };
    form(
      no ? 'Ubah Data Kamar ' + esc(no) : 'Tambah Kamar',
      `<label>Nomor kamar<input name="no" value="${esc(r.no)}" placeholder="Contoh: B205" ${no ? 'readonly' : ''}></label><label>Kapasitas (orang)<input name="cap" type="number" min="1" value="${r.cap}"></label><label>Fasilitas<input name="fac" value="${esc(r.fac)}"><small>Status kamar otomatis mengikuti jumlah pengHUNARA aktif.</small></label>`,
      'room',
      esc(no),
      batal() + simpan(),
    );
  },
  delRoom: (no) => {
    if (occ(no) || db.apps.some((a) => a.room === no && a.status === 'Menunggu'))
      return toast('Kamar ini masih punya pengHUNARA atau pengajuan yang menunggu.');
    form(
      `Hapus Kamar ${esc(no)}?`,
      '<p class="muted">Data kamar ini bakal dihapus.</p>',
      'delRoom',
      esc(no),
      batal() + simpan('Hapus Kamar', 'danger'),
    );
  },
  review: (id) => {
    const a = db.apps.find((x) => x.id == id),
      u = who(a.user),
      k = room(a.room);
    form(
      'Detail Pengajuan',
      kv('Nama', esc(u.name)) +
        kv('NPM', u.username) +
        kv('Program studi', 'Teknik Informatika') +
        kv('Kelas', esc(a.kelas || '-')) +
        kv('Kamar dipilih', `${esc(a.room)} (${occ(a.room)} dari ${k ? k.cap : 0} terisi)`) +
        kv('Periode', tgl(a.start) + ' – ' + tgl(a.end)) +
        kv('Nomor telepon', esc(a.phone || '-')) +
        `<p style="padding:6px 0">Alasan: ${esc(a.reason || '-')}</p>` +
        kv('Status saat ini', tag(a.status)),
      'review',
      id,
      batal('Tutup') +
        '<button class="btn sm danger" name="decision" value="Ditolak">Tolak</button><button class="btn sm" name="decision" value="Disetujui">Setujui</button>',
    );
  },
  resident: (id) => {
    const r = db.residents.find((x) => x.id == id);
    form(
      'Kelola Data pengHUNARA',
      `<label>Nama pengHUNARA<input value="${esc(who(r.user).name)}" readonly></label><label>Kamar<select name="room">${options(
        db.rooms
          .filter((k) => k.no === r.room || roomStatus(k) === 'Tersedia')
          .map((k) => esc(k.no)),
        r.room,
      )}</select><small>Cuma kamar yang belum penuh yang bisa dipilih.</small></label><label>Mulai hunian<input type="date" name="start" value="${r.start}"></label><label>Selesai hunian<input type="date" name="end" value="${r.end}"></label><label>Status pengHUNARA<select name="status">${options(['Aktif', 'Selesai'], r.status)}</select></label>`,
      'resident',
      id,
      batal() + simpan('Simpan Perubahan'),
    );
  },
  pay: () => {
    if (!active().length) return toast('Belum ada pengHUNARA aktif.');
    form(
      'Catat Pembayaran',
      `<label>pengHUNARA<select name="resident">${active()
        .map((r) => `<option value="${r.id}">${esc(who(r.user).name)} (${esc(r.room)})</option>`)
        .join(
          '',
        )}</select></label><label>Periode<input type="month" name="month" value="${today().slice(0, 7)}"></label><label>Nominal (Rp)<input type="number" name="amount" min="1" placeholder="Masukkan nominal"></label><label>Tanggal bayar<input type="date" name="paidOn" max="${today()}" value="${today()}"><small>Data tersimpan dengan status Menunggu Verifikasi.</small></label>`,
      'pay',
      '',
      batal() + simpan(),
    );
  },
  verify: (id) => {
    const p = db.payments.find((x) => x.id == id);
    form(
      'Verifikasi Pembayaran',
      kv('pengHUNARA', resName(p.resident)) +
        kv('Kamar', esc(p.room)) +
        kv('Periode', bln(p.month)) +
        kv('Nominal', rp(p.amount)) +
        kv('Status', tag(p.status)),
      'verify',
      id,
      batal() + simpan('Verifikasi sebagai Lunas'),
    );
  },
};

/* ---------- Simpan formulir (dengan validasi, NFR-04) ---------- */
const FORMS = {
  login: async (d) => {
    const r = await api('login.php', { username: d.username.trim(), password: d.password });
    if (!r.ok) {
      flash = r.error || 'Username atau password belum cocok. Coba cek lagi, ya.';
      return render();
    }
    session = r.user.username;
    csrf = r.csrf;
    resetIdle();
    go(r.user.role === 'admin' ? '#/admin' : picked ? '#/mhs/ajukan' : '#/mhs');
  },
  apply: async (d) => {
    const k = room(d.room);
    if (!k || roomStatus(k) !== 'Tersedia') return fail('Yah, kamar itu sudah nggak tersedia.');
    if (myRes() || myApps().some((a) => a.status === 'Menunggu'))
      return fail('Kamu belum bisa kirim pengajuan baru.');
    if (!/^[0-9+\- ]{9,16}$/.test(d.phone.trim()))
      return fail('Nomor teleponnya dicek lagi, ya (9 sampai 16 karakter angka).');
    if (!d.start || !d.end || d.start < today() || d.end <= d.start)
      return fail(
        'Cek lagi tanggalnya: mulai nggak boleh sudah lewat, dan selesai harus setelah mulai.',
      );
    if (!d.reason.trim()) return fail('Alasan pengajuannya diisi dulu, ya.');
    if (!d.agree) return fail('Centang dulu pernyataan datanya, ya.');
    const r = await api('apply.php', {
      room: d.room,
      start: d.start,
      end: d.end,
      kelas: d.kelas,
      phone: d.phone.trim(),
      reason: d.reason.trim(),
      agree: true,
    });
    if (!r.ok) return fail(r.error);
    picked = '';
    go('#/mhs/status');
    toast('Sip, pengajuanmu sudah terkirim!');
  },
  room: async (d, no) => {
    const n = d.no.trim().toUpperCase(),
      cap = Number(d.cap);
    if (!/^[A-Z]\d{3}$/.test(n))
      return fail('Format nomor kamar: satu huruf dan tiga angka, contohnya B205.');
    if (!no && room(n)) return fail('Nomor kamar itu sudah dipakai.');
    if (!Number.isInteger(cap) || cap < 1 || cap < occ(n))
      return fail('Kapasitas harus angka bulat dan nggak boleh kurang dari jumlah pengHUNARA.');
    if (!d.fac.trim()) return fail('Fasilitasnya diisi dulu, ya.');
    const r = await api('room_save.php', { no: n, cap, fac: d.fac.trim(), isNew: !no });
    if (!r.ok) return fail(r.error);
    done('Sip, data kamar tersimpan.');
  },
  delRoom: async (d, no) => {
    const r = await api('room_delete.php', { no });
    if (!r.ok) return fail(r.error);
    done('Kamar sudah dihapus.');
  },
  review: async (d, id) => {
    const a = db.apps.find((x) => x.id == id),
      ok = d.decision === 'Disetujui';
    if (!d.decision) return;
    if (!a) return fail('Pengajuan tidak ditemukan.');
    if (a.status !== 'Menunggu') return fail('Pengajuan ini sudah diputuskan.');
    const k = room(a.room),
      before = occ(a.room),
      total = active().length;
    if (ok) {
      if (!k || before >= k.cap) return fail('Kamarnya sudah penuh atau nggak ada.');
      if (active().some((r) => r.user === a.user))
        return fail('Mahasiswa ini sudah jadi pengHUNARA aktif.');
    }
    const res = await api('review.php', { id: a.id, decision: d.decision });
    if (!res.ok) return fail(res.error);
    await loadData();
    render();
    const name = esc(who(a.user).name);
    popup(
      ok
        ? `<h2>Pengajuan Disetujui</h2><p>${name} otomatis tercatat sebagai pengHUNARA aktif Kamar ${esc(a.room)}.</p>${kv('Isi kamar ' + esc(a.room), `${before}/${k.cap} menjadi ${occ(a.room)}/${k.cap}`)}${kv('Status kamar', tag(roomStatus(k)))}${kv('pengHUNARA aktif', `${total} menjadi ${active().length}`)}<div class="actions">${act('Kembali ke Dashboard', 'go', '#/admin', 'outline')}${act('Lihat Data pengHUNARA', 'go', '#/admin/penghunara', '')}</div>`
        : `<h2>Pengajuan Ditolak</h2><p>Status pengajuan ${name} diubah jadi Ditolak. Data kamar nggak berubah.</p><div class="actions">${act('Selesai', 'close', '', '')}</div>`,
    );
  },
  resident: async (d, id) => {
    const r = db.residents.find((x) => x.id == id),
      k = room(d.room);
    if (!d.start || !d.end || d.end <= d.start)
      return fail('Tanggal selesai harus setelah tanggal mulai.');
    if (d.status === 'Aktif') {
      if (!k || occ(d.room) - (r.status === 'Aktif' && r.room === d.room ? 1 : 0) >= k.cap)
        return fail('Kamar tujuannya sudah penuh.');
      if (active().some((x) => x.user === r.user && x.id !== r.id))
        return fail('Mahasiswa ini punya data hunian aktif lain.');
    }
    const res = await api('resident_save.php', {
      id: r.id,
      room: d.room,
      start: d.start,
      end: d.end,
      status: d.status,
    });
    if (!res.ok) return fail(res.error);
    done('Sip, data pengHUNARA diperbarui.');
  },
  pay: async (d) => {
    const r = db.residents.find((x) => x.id == d.resident),
      amount = Number(d.amount);
    if (!d.month || !d.paidOn || !(amount > 0) || d.paidOn > today())
      return fail('Lengkapi periode, nominal, dan tanggal bayarnya, ya.');
    const old = db.payments.find((p) => p.resident === r.id && p.month === d.month);
    if (old && old.status !== 'Belum Dibayar') return fail('Pembayaran periode ini sudah dicatat.');
    const res = await api('payment_create.php', {
      resident: r.id,
      month: d.month,
      amount,
      paidOn: d.paidOn,
    });
    if (!res.ok) return fail(res.error);
    done('Pembayaran sudah dicatat.');
  },
  verify: async (d, id) => {
    const res = await api('payment_verify.php', { id });
    if (!res.ok) return fail(res.error);
    done('Sip, pembayaran sudah diverifikasi.');
  },
};

addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) ACTIONS[b.dataset.act](b.dataset.arg);
});
addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target,
    d = Object.fromEntries(new FormData(f)),
    btn = e.submitter;
  if (btn && btn.name) d[btn.name] = btn.value;
  if (btn) btn.disabled = true;
  try {
    await FORMS[f.dataset.form](d, f.dataset.id);
  } catch (err) {
    console.error(err);
    toast('Ada kendala saat memproses. Coba lagi, ya.');
  } finally {
    if (btn) btn.disabled = false;
  }
});
addEventListener('change', (e) => {
  if (e.target.matches('[data-month]')) {
    reportMonth = e.target.value;
    render();
  }
});

/* ---------- Logout & sesi otomatis berakhir (FR-04, NFR-08) ---------- */
async function logout(msg) {
  $('#toast').style.display = 'none';
  await api('logout.php', {});
  session = null;
  USERS = [];
  csrf = '';
  picked = '';
  flash = msg;
  clearTimeout(idleTimer);
  go(msg ? '#/masuk' : '#/');
}
function resetIdle() {
  clearTimeout(idleTimer);
  if (session)
    idleTimer = setTimeout(
      () => logout('Sesimu berakhir karena lama nggak ada aktivitas. Masuk lagi, ya.'),
      IDLE_MS,
    );
}
['click', 'keydown', 'scroll'].forEach((ev) => addEventListener(ev, resetIdle, { passive: true }));
boot();
