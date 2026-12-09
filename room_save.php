<?php
/** POST (admin) {no, cap, fac, isNew} -> tambah kamar baru atau ubah kapasitas/fasilitas kamar. */
require __DIR__ . '/_init.php';

[$admin, $in] = aksiTulis('admin');
$pdo = db();

$no   = strtoupper(teks($in['no'] ?? '', 4));
$cap  = $in['cap'] ?? null;
$fac  = teks($in['fac'] ?? '', 255);
$baru = !empty($in['isNew']);

if (!preg_match('/^[A-Z][0-9]{3}$/', $no)) {
    gagal('Format nomor kamar: satu huruf dan tiga angka, contohnya B205.');
}
if (!is_int($cap) || $cap < 1 || $cap > 20) {
    gagal('Kapasitas harus angka bulat, minimal 1 dan maksimal 20.');
}
if ($fac === '') {
    gagal('Fasilitasnya diisi dulu, ya.');
}

try {
    $st = $pdo->prepare('SELECT no_kamar FROM kamar WHERE no_kamar = ?');
    $st->execute([$no]);
    $ada = (bool) $st->fetch();

    if ($baru) {
        if ($ada) {
            gagal('Nomor kamar itu sudah dipakai.', 409);
        }
        $st = $pdo->prepare('INSERT INTO kamar (no_kamar, kapasitas, fasilitas) VALUES (?, ?, ?)');
        $st->execute([$no, $cap, $fac]);
    } else {
        if (!$ada) {
            gagal('Kamar tidak ditemukan.', 404);
        }
        $st = $pdo->prepare("SELECT COUNT(*) AS n FROM penghuni WHERE no_kamar = ? AND status = 'Aktif'");
        $st->execute([$no]);
        if ($cap < (int) $st->fetch()['n']) {
            gagal('Kapasitas harus angka bulat dan nggak boleh kurang dari jumlah pengHUNARA.', 409);
        }
        $st = $pdo->prepare('UPDATE kamar SET kapasitas = ?, fasilitas = ? WHERE no_kamar = ?');
        $st->execute([$cap, $fac, $no]);
    }
} catch (PDOException $e) {
    if ($e->getCode() === '45000') {
        gagal('Kapasitas harus angka bulat dan nggak boleh kurang dari jumlah pengHUNARA.', 409);
    }
    throw $e;
}

jsonOut(['ok' => true]);
