import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSnapTransaction, midtransConfig } from '@/lib/midtrans/server';

const json = (body, status = 200) => NextResponse.json(body, { status });
const body = z.object({ reservation_id: z.string().uuid() });

export async function POST(req) {
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ message: 'Reservasi tidak valid.' }, 422);

  let cfg;
  try { cfg = midtransConfig(); } catch { return json({ message: 'Pembayaran online belum dikonfigurasi oleh salon.' }, 500); }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ message: 'Silakan login terlebih dahulu.' }, 401);

  // dibaca dengan sesi pelanggan => dibatasi RLS
  const { data: r, error } = await supabase.from('reservations')
    .select('id, code, status, customer_id, customer_name, customer_phone, customer_email, payment:payments(id, status, amount, discount, total), items:reservation_items(service_id, position, service_name_snapshot, price_snapshot)')
    .eq('id', parsed.data.reservation_id).maybeSingle();
  if (error) return json({ message: 'Gagal membaca reservasi.' }, 500);
  if (!r || r.customer_id !== user.id) return json({ message: 'Reservasi tidak ditemukan.' }, 404);
  const pay = Array.isArray(r.payment) ? r.payment[0] : r.payment;
  if (!pay) return json({ message: 'Tagihan reservasi belum tersedia.' }, 404);
  if (r.status === 'cancelled') return json({ message: 'Reservasi sudah dibatalkan.' }, 409);
  if (pay.status !== 'unpaid') return json({ message: 'Reservasi ini sudah dibayar.' }, 409);

  // nominal selalu dari database, bukan dari klien
  const gross = Math.round(Number(pay.total));
  if (!(gross > 0)) return json({ message: 'Tidak ada tagihan yang perlu dibayar.' }, 422);
  const amount = Math.round(Number(pay.amount));
  const discount = Math.round(Number(pay.discount || 0));

  let items = (r.items || []).sort((a, b) => a.position - b.position).map((i) => ({
    id: String(i.service_id).slice(0, 50), name: String(i.service_name_snapshot).slice(0, 50), price: Math.round(Number(i.price_snapshot)), quantity: 1,
  }));
  if (!items.length || items.reduce((a, i) => a + i.price, 0) !== amount) items = [{ id: r.code, name: `Reservasi ${r.code}`.slice(0, 50), price: amount, quantity: 1 }];
  if (discount > 0) items.push({ id: 'DISCOUNT', name: 'Diskon', price: -discount, quantity: 1 });
  if (items.reduce((a, i) => a + i.price * i.quantity, 0) !== gross) items = [{ id: r.code, name: `Reservasi ${r.code}`.slice(0, 50), price: gross, quantity: 1 }];

  const orderId = `${r.code}-${Date.now().toString(36)}`; // unik per percobaan bayar (maks 50 karakter)
  let snap;
  try {
    snap = await createSnapTransaction({
      transaction_details: { order_id: orderId, gross_amount: gross },
      item_details: items,
      customer_details: { first_name: r.customer_name || 'Pelanggan', email: r.customer_email || user.email, phone: r.customer_phone || undefined },
      credit_card: { secure: true },
      expiry: { unit: 'hours', duration: 24 },
      callbacks: { finish: `${new URL(req.url).origin}/pelanggan/aktif` },
    });
  } catch (e) {
    return json({ message: `Gagal membuat transaksi Midtrans: ${e.message}` }, 502);
  }

  const { error: upErr } = await createAdminClient().from('payments').update({ midtrans_order_id: orderId }).eq('id', pay.id);
  if (upErr) console.error('[midtrans] gagal menyimpan order_id', upErr.message);

  return json({ token: snap.token, redirect_url: snap.redirect_url, order_id: orderId, client_key: cfg.clientKey, snap_js_url: cfg.snapJs });
}
