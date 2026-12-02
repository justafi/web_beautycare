'use client';
import { fail } from '@/api/client';

let snapLoading = null;
function loadSnap(url, clientKey) {
  if (window.snap) return Promise.resolve(window.snap);
  if (!snapLoading) {
    snapLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url; s.async = true; s.setAttribute('data-client-key', clientKey);
      s.onload = () => resolve(window.snap);
      s.onerror = () => { snapLoading = null; s.remove(); reject(fail(0, 'Gagal memuat halaman pembayaran Midtrans. Periksa koneksi Anda.')); };
      document.head.appendChild(s);
    });
  }
  return snapLoading;
}

const post = async (url, payload) => {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); }
  catch { throw fail(0, 'Tidak dapat terhubung ke server. Periksa koneksi Anda.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status, j.message || 'Terjadi kesalahan.');
  return j;
};

/**
 * Buka popup pembayaran Midtrans Snap untuk sebuah reservasi.
 * Resolve: 'success' | 'pending' | 'closed'. Reject jika gagal.
 * Setelah popup selesai, status dicek ulang ke Midtrans (sync) agar tampilan langsung benar.
 */
export async function payReservation(reservationId) {
  const t = await post('/api/payments/midtrans/token', { reservation_id: reservationId });
  const snap = await loadSnap(t.snap_js_url, t.client_key);
  const result = await new Promise((resolve, reject) => {
    snap.pay(t.token, {
      onSuccess: () => resolve('success'),
      onPending: () => resolve('pending'),
      onError: () => reject(fail(402, 'Pembayaran gagal. Silakan coba lagi.')),
      onClose: () => resolve('closed'),
    });
  });
  try { await post('/api/payments/midtrans/sync', { reservation_id: reservationId }); } catch { /* webhook akan menyusul */ }
  return result;
}
