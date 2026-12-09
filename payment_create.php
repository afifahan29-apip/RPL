<?php
/**
 * POST (admin) {resident, month, amount, paidOn} -> catat pembayaran, status jadi "Menunggu Verifikasi".
 * Kalau periode itu sudah punya tagihan "Belum Dibayar", barisnya diperbarui (bukan dobel).
 */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$pid     = (int) ($in['resident'] ?? 0);
$periode = $in['month'] ?? '';
$nominal = $in['amount'] ?? null;
$tglBayar = $in['paidOn'] ?? '';

if (!is_string($periode) || !preg_match('/^[0-9]{4}-(0[1-9]|1[0-2])$/', $periode)
    || !is_int($nominal) || $nominal < 1 || $nominal > 100000000
    || !tanggalValid($tglBayar) || $tglBayar > hariIni()) {
    gagal('Lengkapi periode, nominal, dan tanggal bayarnya, ya.');
}

try {
    $pdo->beginTransaction();

    $st = $pdo->prepare("SELECT id, no_kamar FROM penghuni WHERE id = ? AND status = 'Aktif'" . kunci());
    $st->execute([$pid]);
    $h = $st->fetch();
    if (!$h) {
        gagalTx('pengHUNARA tidak ditemukan atau sudah tidak aktif.', 404);
    }

    $st = $pdo->prepare('SELECT id, status FROM pembayaran WHERE penghuni_id = ? AND periode = ?' . kunci());
    $st->execute([$pid, $periode]);
    $lama = $st->fetch();

    if ($lama && $lama['status'] !== 'Belum Dibayar') {
        gagalTx('Pembayaran periode ini sudah dicatat.', 409);
    }

    if ($lama) {
        $st = $pdo->prepare(
            "UPDATE pembayaran
                SET no_kamar = ?, nominal = ?, tanggal_bayar = ?, tanggal_verifikasi = NULL,
                    status = 'Menunggu Verifikasi'
              WHERE id = ?"
        );
        $st->execute([$h['no_kamar'], $nominal, $tglBayar, $lama['id']]);
    } else {
        $st = $pdo->prepare(
            "INSERT INTO pembayaran (penghuni_id, no_kamar, periode, nominal, tanggal_bayar, status)
             VALUES (?, ?, ?, ?, ?, 'Menunggu Verifikasi')"
        );
        $st->execute([$pid, $h['no_kamar'], $periode, $nominal, $tglBayar]);
    }

    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e->getCode() === '23000') {
        gagal('Pembayaran periode ini sudah dicatat.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true]);
