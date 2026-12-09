<?php
/** POST (mahasiswa) {room, start, end, kelas, phone, reason, agree} -> kirim pengajuan hunian. */
require __DIR__ . '/_init.php';

[$u, $in] = aksiTulis('mahasiswa');
$pdo = db();

$room   = strtoupper(teks($in['room'] ?? '', 4));
$kelas  = teks($in['kelas'] ?? '', 30);
$telp   = teks($in['phone'] ?? '', 20);
$alasan = teks($in['reason'] ?? '', 300);
$mulai  = $in['start'] ?? '';
$selesai = $in['end'] ?? '';

if (!in_array($kelas, ['Reguler', 'Ekstensi / Karyawan'], true)) {
    gagal('Pilih kelasnya dulu, ya.');
}
if (!preg_match('/^[0-9+\- ]{9,16}$/', $telp)) {
    gagal('Nomor teleponnya dicek lagi, ya (9 sampai 16 karakter angka).');
}
if (!tanggalValid($mulai) || !tanggalValid($selesai) || $mulai < hariIni() || $selesai <= $mulai) {
    gagal('Cek lagi tanggalnya: mulai nggak boleh sudah lewat, dan selesai harus setelah mulai.');
}
if ($alasan === '') {
    gagal('Alasan pengajuannya diisi dulu, ya.');
}
if (empty($in['agree'])) {
    gagal('Centang dulu pernyataan datanya, ya.');
}

$st = $pdo->prepare('SELECT status FROM v_status_kamar WHERE no_kamar = ?');
$st->execute([$room]);
$k = $st->fetch();
if (!$k || $k['status'] !== 'Tersedia') {
    gagal('Yah, kamar itu sudah nggak tersedia.', 409);
}

$st = $pdo->prepare(
    "SELECT
       (SELECT COUNT(*) FROM penghuni  WHERE username = ? AND status = 'Aktif') +
       (SELECT COUNT(*) FROM pengajuan WHERE username = ? AND status = 'Menunggu') AS n"
);
$st->execute([$u['username'], $u['username']]);
if ((int) $st->fetch()['n'] > 0) {
    gagal('Kamu belum bisa kirim pengajuan baru.', 409);
}

try {
    $st = $pdo->prepare(
        "INSERT INTO pengajuan
           (username, no_kamar, tanggal_pengajuan, mulai, selesai, kelas, telepon, alasan, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu')"
    );
    $st->execute([$u['username'], $room, hariIni(), $mulai, $selesai, $kelas, $telp, $alasan]);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') { // sudah ada pengajuan "Menunggu" (aturan unik di database)
        gagal('Kamu belum bisa kirim pengajuan baru.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
