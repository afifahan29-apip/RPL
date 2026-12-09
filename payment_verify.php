<?php
/** POST (admin) {id} -> verifikasi pembayaran jadi "Lunas" (hanya yang berstatus "Menunggu Verifikasi"). */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$id = (int) ($in['id'] ?? 0);

$pdo->beginTransaction();

$st = $pdo->prepare('SELECT status FROM pembayaran WHERE id = ?' . kunci());
$st->execute([$id]);
$p = $st->fetch();
if (!$p) {
    gagalTx('Data pembayaran tidak ditemukan.', 404);
}
if ($p['status'] !== 'Menunggu Verifikasi') {
    gagalTx('Pembayaran ini tidak sedang menunggu verifikasi.', 409);
}

$st = $pdo->prepare("UPDATE pembayaran SET status = 'Lunas', tanggal_verifikasi = ? WHERE id = ?");
$st->execute([hariIni(), $id]);

$pdo->commit();

jsonOut(['ok' => true]);
