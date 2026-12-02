import crypto from 'node:crypto';

export function midtransConfig() {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  const clientKey = process.env.MIDTRANS_CLIENT_KEY;
  if (!serverKey || !clientKey) throw new Error('MIDTRANS_SERVER_KEY / MIDTRANS_CLIENT_KEY belum diisi.');
  const prod = process.env.MIDTRANS_IS_PRODUCTION === 'true';
  return {
    serverKey, clientKey,
    snapApi: prod ? 'https://app.midtrans.com/snap/v1/transactions' : 'https://app.sandbox.midtrans.com/snap/v1/transactions',
    coreApi: prod ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com',
    snapJs: prod ? 'https://app.midtrans.com/snap/snap.js' : 'https://app.sandbox.midtrans.com/snap/snap.js',
  };
}

const basic = (serverKey) => `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
const headers = (serverKey) => ({ 'Content-Type': 'application/json', Accept: 'application/json', Authorization: basic(serverKey) });

export async function createSnapTransaction(payload) {
  const cfg = midtransConfig();
  const res = await fetch(cfg.snapApi, { method: 'POST', headers: headers(cfg.serverKey), body: JSON.stringify(payload), cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json.error_messages?.join(' ') || json.status_message || `Midtrans menolak permintaan (${res.status}).`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return json; // { token, redirect_url }
}

/** Status transaksi langsung dari Midtrans (sumber tepercaya, dipakai tombol sync). null jika order belum ada. */
export async function fetchTransactionStatus(orderId) {
  const cfg = midtransConfig();
  const res = await fetch(`${cfg.coreApi}/v2/${encodeURIComponent(orderId)}/status`, { headers: headers(cfg.serverKey), cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (json.status_code === '404' || res.status === 404) return null;
  if (!res.ok) throw new Error(json.status_message || `Gagal membaca status Midtrans (${res.status}).`);
  return json;
}

/** signature_key = SHA512(order_id + status_code + gross_amount + serverKey) */
export function verifySignature(n, serverKey) {
  if (!n?.order_id || !n?.status_code || !n?.gross_amount || !n?.signature_key) return false;
  const expected = crypto.createHash('sha512').update(`${n.order_id}${n.status_code}${n.gross_amount}${serverKey}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(n.signature_key));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Nilai method di tabel payments dibatasi: cash | transfer | qris | card | other
export function mapPaymentMethod(type) {
  if (['qris', 'gopay', 'shopeepay'].includes(type)) return 'qris';
  if (type === 'credit_card') return 'card';
  if (['bank_transfer', 'echannel', 'permata'].includes(type)) return 'transfer';
  return 'other';
}

const toIso = (wibString) => {
  const d = wibString ? new Date(`${String(wibString).replace(' ', 'T')}+07:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

/**
 * Terapkan status transaksi Midtrans ke tabel payments. Idempotent (notifikasi bisa datang berkali-kali / tidak berurutan).
 * order_id berformat `${kodeReservasi}-${suffix}`, sehingga pembayaran dari percobaan lama tetap bisa dikenali.
 */
export async function applyMidtransStatus(admin, n) {
  const orderId = String(n.order_id || '');
  const cut = orderId.lastIndexOf('-');
  if (cut < 1) return { ok: false, reason: 'order_id tidak dikenali' };

  const { data: r, error } = await admin.from('reservations')
    .select('id, code, payment:payments(id, status, total, midtrans_order_id)').eq('code', orderId.slice(0, cut)).maybeSingle();
  if (error) throw new Error(error.message);
  const pay = Array.isArray(r?.payment) ? r.payment[0] : r?.payment;
  if (!r || !pay) return { ok: false, reason: 'reservasi tidak ditemukan' };

  const ts = n.transaction_status;
  const paid = ts === 'settlement' || (ts === 'capture' && (!n.fraud_status || n.fraud_status === 'accept'));

  if (paid) {
    if (pay.status === 'paid' || pay.status === 'refunded') return { ok: true, status: pay.status };
    if (Math.round(Number(n.gross_amount)) !== Math.round(Number(pay.total))) {
      console.error('[midtrans] gross_amount tidak sama dengan tagihan', { orderId, gross: n.gross_amount, total: pay.total });
      return { ok: false, reason: 'nominal tidak sesuai' };
    }
    const { error: e } = await admin.from('payments').update({
      status: 'paid', method: mapPaymentMethod(n.payment_type), paid_at: toIso(n.settlement_time || n.transaction_time),
      midtrans_order_id: orderId, midtrans_transaction_id: n.transaction_id || null, midtrans_payment_type: n.payment_type || null,
      note: `Dibayar via Midtrans (${n.payment_type || '-'})`,
    }).eq('id', pay.id).eq('status', 'unpaid');
    if (e) throw new Error(e.message);
    return { ok: true, status: 'paid' };
  }

  if (ts === 'refund' && pay.status === 'paid') {
    const { error: e } = await admin.from('payments').update({ status: 'refunded' }).eq('id', pay.id);
    if (e) throw new Error(e.message);
    return { ok: true, status: 'refunded' };
  }

  // pending / deny / cancel / expire: tagihan tetap "unpaid", pelanggan bisa membayar ulang
  return { ok: true, status: pay.status };
}
