<?php
/** POST (admin) {no} -> hapus kamar (hanya kalau tidak dihuni, tidak ada pengajuan menunggu, dan tidak punya riwayat). */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$no = strtoupper(teks($in['no'] ?? '', 4));

$st = $pdo->prepare(
    "SELECT
       (SELECT COUNT(*) FROM penghuni  WHERE no_kamar = ? AND status = 'Aktif') +
       (SELECT COUNT(*) FROM pengajuan WHERE no_kamar = ? AND status = 'Menunggu') AS n"
);
$st->execute([$no, $no]);
if ((int) $st->fetch()['n'] > 0) {
    gagal('Kamar ini masih punya pengHUNARA atau pengajuan yang menunggu.', 409);
}

try {
    $st = $pdo->prepare('DELETE FROM kamar WHERE no_kamar = ?');
    $st->execute([$no]);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') { // masih dipakai oleh riwayat pengajuan/hunian/pembayaran
        gagal('Kamar ini punya riwayat pengajuan atau pembayaran, jadi nggak bisa dihapus.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true]);
