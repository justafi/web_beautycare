import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { applyMidtransStatus, midtransConfig, verifySignature } from '@/lib/midtrans/server';

// Daftarkan URL ini di Midtrans Dashboard → Settings → Payment → Notification URL
// https://<domain-anda>/api/payments/midtrans/notification
export async function POST(req) {
  let cfg;
  try { cfg = midtransConfig(); } catch { return NextResponse.json({ message: 'Midtrans belum dikonfigurasi.' }, { status: 500 }); }

  const n = await req.json().catch(() => null);
  if (!n || !verifySignature(n, cfg.serverKey)) return NextResponse.json({ message: 'Signature tidak valid.' }, { status: 403 });

  try {
    const result = await applyMidtransStatus(createAdminClient(), n);
    // selalu 200 agar Midtrans tidak mengulang notifikasi yang memang tidak relevan (mis. tes dari dashboard)
    return NextResponse.json({ received: true, ...result });
  } catch (e) {
    console.error('[midtrans] notifikasi gagal diproses', e.message);
    return NextResponse.json({ message: 'Gagal memproses notifikasi.' }, { status: 500 }); // Midtrans akan mencoba lagi
  }
}
