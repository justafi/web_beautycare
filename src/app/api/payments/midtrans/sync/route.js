import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { applyMidtransStatus, fetchTransactionStatus } from '@/lib/midtrans/server';

const json = (body, status = 200) => NextResponse.json(body, { status });
const body = z.object({ reservation_id: z.string().uuid() });

// Dipanggil klien setelah popup Snap ditutup: menarik status terbaru langsung dari Midtrans,
// sehingga status tetap benar walau webhook belum sampai (mis. saat development di localhost).
export async function POST(req) {
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ message: 'Reservasi tidak valid.' }, 422);

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ message: 'Silakan login terlebih dahulu.' }, 401);

  const { data: r } = await supabase.from('reservations')
    .select('id, customer_id, payment:payments(status, midtrans_order_id)').eq('id', parsed.data.reservation_id).maybeSingle();
  if (!r || r.customer_id !== user.id) return json({ message: 'Reservasi tidak ditemukan.' }, 404);
  const pay = Array.isArray(r.payment) ? r.payment[0] : r.payment;
  if (!pay?.midtrans_order_id || pay.status !== 'unpaid') return json({ payment_status: pay?.status || null });

  try {
    const trx = await fetchTransactionStatus(pay.midtrans_order_id);
    if (!trx) return json({ payment_status: pay.status });
    const out = await applyMidtransStatus(createAdminClient(), trx);
    return json({ payment_status: out.status || pay.status });
  } catch (e) {
    return json({ message: e.message }, 502);
  }
}
