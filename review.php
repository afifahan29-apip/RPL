<?php
/**
 * POST (admin) {id, decision: "Disetujui" | "Ditolak"}
 * Kalau disetujui: mahasiswa otomatis tercatat sebagai penghuni aktif (FR-10).
 * Semua langkah dalam satu transaksi, kamar dikunci supaya dua admin tidak menyetujui bersamaan.
 */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$id = (int) ($in['id'] ?? 0);
$keputusan = $in['decision'] ?? '';
if (!in_array($keputusan, ['Disetujui', 'Ditolak'], true)) {
    gagal('Keputusan tidak valid.');
}

try {
    $pdo->beginTransaction();

    $st = $pdo->prepare('SELECT * FROM pengajuan WHERE id = ?' . kunci());
    $st->execute([$id]);
    $a = $st->fetch();
    if (!$a) {
        gagalTx('Pengajuan tidak ditemukan.', 404);
    }
    if ($a['status'] !== 'Menunggu') {
        gagalTx('Pengajuan ini sudah diputuskan.', 409);
    }

    if ($keputusan === 'Disetujui') {
        $st = $pdo->prepare('SELECT kapasitas FROM kamar WHERE no_kamar = ?' . kunci());
        $st->execute([$a['no_kamar']]);
        $k = $st->fetch();
        if (!$k) {
            gagalTx('Kamarnya sudah penuh atau nggak ada.', 409);
        }

        $st = $pdo->prepare("SELECT COUNT(*) AS n FROM penghuni WHERE no_kamar = ? AND status = 'Aktif'");
        $st->execute([$a['no_kamar']]);
        if ((int) $st->fetch()['n'] >= (int) $k['kapasitas']) {
            gagalTx('Kamarnya sudah penuh atau nggak ada.', 409);
        }

        $st = $pdo->prepare("SELECT COUNT(*) AS n FROM penghuni WHERE username = ? AND status = 'Aktif'");
        $st->execute([$a['username']]);
        if ((int) $st->fetch()['n'] > 0) {
            gagalTx('Mahasiswa ini sudah jadi pengHUNARA aktif.', 409);
        }

        $st = $pdo->prepare(
            "INSERT INTO penghuni (username, no_kamar, mulai, selesai, status) VALUES (?, ?, ?, ?, 'Aktif')"
        );
        $st->execute([$a['username'], $a['no_kamar'], $a['mulai'], $a['selesai']]);
    }

    $st = $pdo->prepare('UPDATE pengajuan SET status = ? WHERE id = ?');
    $st->execute([$keputusan, $id]);

    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    // 45000 = kamar penuh (trigger), 23000 = sudah punya hunian aktif (aturan unik)
    if ($e->getCode() === '45000') {
        gagal('Kamarnya sudah penuh atau nggak ada.', 409);
    }
    if ($e->getCode() === '23000') {
        gagal('Mahasiswa ini sudah jadi pengHUNARA aktif.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true]);
