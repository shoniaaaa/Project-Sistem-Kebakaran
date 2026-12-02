// Simulasi alat: kirim data palsu ke API tiap 5 detik
// Berguna untuk menguji API dan dashboard sebelum alat asli jadi.
// Jalankan di terminal kedua: npm run simulasi  (server harus sudah hidup)

const URL_API = 'http://localhost:3000/api/data';
const T_WASPADA = 35;
const T_BAHAYA = 40;

function statusDariSuhu(t) {
  if (t >= T_BAHAYA) return 'BAHAYA';
  if (t >= T_WASPADA) return 'WASPADA';
  return 'AMAN';
}

function acak(min, max) {
  return Math.round((min + Math.random() * (max - min)) * 10) / 10;
}

async function kirim(node, suhu, kelembapan, asap) {
  const body = { node, suhu, kelembapan, asap, status: statusDariSuhu(suhu) };
  try {
    const res = await fetch(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    console.log(res.status, JSON.stringify(body));
  } catch (e) {
    console.log('Gagal kirim. Pastikan server hidup:', e.message);
  }
}

setInterval(() => {
  kirim('ruangan1', acak(26, 33), acak(55, 75), acak(80, 150));
  // node plafon dibuat lebih panas, kadang melewati batas
  kirim('plafon1', acak(30, 43), null, acak(100, 400));
}, 5000);

console.log('Simulasi berjalan, tekan Ctrl+C untuk berhenti');
