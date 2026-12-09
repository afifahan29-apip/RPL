<?php
/** POST (admin) {id, room, start, end, status} -> ubah data hunian (pindah kamar, ubah periode, atau tandai selesai). */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$id      = (int) ($in['id'] ?? 0);
$room    = strtoupper(teks($in['room'] ?? '', 4));
$mulai   = $in['start'] ?? '';
$selesai = $in['end'] ?? '';
$status  = $in['status'] ?? '';

if (!in_array($status, ['Aktif', 'Selesai'], true)) {
    gagal('Status pengHUNARA tidak valid.');
}
if (!tanggalValid($mulai) || !tanggalValid($selesai) || $selesai <= $mulai) {
    gagal('Tanggal selesai harus setelah tanggal mulai.');
}

try {
    $pdo->beginTransaction();

    $st = $pdo->prepare('SELECT * FROM penghuni WHERE id = ?' . kunci());
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) {
        gagalTx('Data hunian tidak ditemukan.', 404);
    }

    $st = $pdo->prepare('SELECT kapasitas FROM kamar WHERE no_kamar = ?' . kunci());
    $st->execute([$room]);
    $k = $st->fetch();
    if (!$k) {
        gagalTx('Kamar tujuannya nggak ada.', 404);
    }

    if ($status === 'Aktif') {
        $st = $pdo->prepare(
            "SELECT COUNT(*) AS n FROM penghuni WHERE no_kamar = ? AND status = 'Aktif' AND id <> ?"
        );
        $st->execute([$room, $id]);
        if ((int) $st->fetch()['n'] >= (int) $k['kapasitas']) {
            gagalTx('Kamar tujuannya sudah penuh.', 409);
        }

        $st = $pdo->prepare(
            "SELECT COUNT(*) AS n FROM penghuni WHERE username = ? AND status = 'Aktif' AND id <> ?"
        );
        $st->execute([$r['username'], $id]);
        if ((int) $st->fetch()['n'] > 0) {
            gagalTx('Mahasiswa ini punya data hunian aktif lain.', 409);
        }
    }

    $st = $pdo->prepare('UPDATE penghuni SET no_kamar = ?, mulai = ?, selesai = ?, status = ? WHERE id = ?');
    $st->execute([$room, $mulai, $selesai, $status, $id]);

    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e->getCode() === '45000') {
        gagal('Kamar tujuannya sudah penuh.', 409);
    }
    if ($e->getCode() === '23000') {
        gagal('Mahasiswa ini punya data hunian aktif lain.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true]);
