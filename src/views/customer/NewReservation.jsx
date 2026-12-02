'use client';
import { CalendarCheck, Check } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, parseError } from '../../api/client.js';
import DatePicker from '../../components/DatePicker.jsx';
import { Button, Card, ConfirmDialog, ErrorState, Field, PageHeader, Spinner, Textarea, cx } from '../../components/ui.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { addDays, formatDate, rupiah, todayWIB } from '../../lib/format.js';
import { payReservation } from '../../lib/midtrans/client.js';
import { useFetch } from '../../lib/useFetch.js';

const MAX_SERVICES = 5;

export default function NewReservation() {
  const toast = useToast();
  const router = useRouter();
  const nav = (to) => router.push(to);
  const params = useSearchParams();
  const services = useFetch('/services');
  const staffRes = useFetch('/staff');
  const salon = useFetch('/salon');
  const [serviceIds, setServiceIds] = useState(() => (params.get('layanan') || '').split(',').filter(Boolean).slice(0, MAX_SERVICES));
  const [staffId, setStaffId] = useState(null);
  const [date, setDate] = useState(params.get('tanggal') || todayWIB());
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // layanan terpilih (urutan = urutan klik), id tak dikenal otomatis diabaikan
  const selected = useMemo(() => serviceIds.map((id) => services.data?.services.find((s) => s.id === id)).filter(Boolean), [services.data, serviceIds]);
  const selectedIds = useMemo(() => selected.map((s) => s.id), [selected]);
  const idsKey = selectedIds.join(',');
  const totalDuration = selected.reduce((a, s) => a + s.duration_min, 0);
  const totalPrice = selected.reduce((a, s) => a + s.price, 0);
  // terapis harus menguasai SEMUA layanan yang dipilih
  const staffOptions = useMemo(() => (staffRes.data?.staff || []).filter((s) => selectedIds.every((id) => s.services.some((x) => x.id === id))), [staffRes.data, idsKey]);
  const staff = staffOptions.find((s) => s.id === staffId);

  const toggle = (id) => setServiceIds((cur) => {
    if (cur.includes(id)) return cur.filter((x) => x !== id);
    if (cur.length >= MAX_SERVICES) { toast.error(`Maksimal ${MAX_SERVICES} layanan per reservasi.`); return cur; }
    return [...cur, id];
  });

  const loadSlots = async () => {
    if (!selectedIds.length || !date) { setSlots([]); return; }
    setSlotsLoading(true); setSlotsError(''); setTime('');
    try {
      const r = await api.get('/slots', { params: { service_ids: selectedIds, date, staff_id: staffId || undefined } });
      setSlots(r.data.slots);
    } catch (e) { setSlotsError(parseError(e).message); setSlots([]); } finally { setSlotsLoading(false); }
  };
  useEffect(() => { loadSlots(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [idsKey, staffId, date]);
  useEffect(() => { if (staffId && !staffOptions.some((s) => s.id === staffId)) setStaffId(null); }, [staffOptions, staffId]);

  const submit = async () => {
    setSaving(true);
    let created;
    try {
      const { data } = await api.post('/reservations', { service_ids: selectedIds, staff_id: staffId || null, date, time, notes: notes || null });
      created = data.reservation;
    } catch (e) {
      toast.error(parseError(e).message);
      setConfirmOpen(false);
      if (e.response?.status === 409) loadSlots(); // slot baru saja diambil orang lain
      setSaving(false);
      return;
    }
    toast.success(`Reservasi ${created.code} berhasil dibuat.`);
    setConfirmOpen(false);
    try {
      // langsung buka pembayaran Midtrans; bila ditutup, pelanggan bisa membayar lagi dari halaman Reservasi aktif
      const res = await payReservation(created.id);
      if (res === 'success') toast.success('Pembayaran berhasil. Menunggu konfirmasi salon.');
      else if (res === 'pending') toast.success('Menunggu pembayaran Anda. Selesaikan sesuai instruksi Midtrans.');
      else toast.error('Pembayaran belum diselesaikan. Anda bisa membayar dari halaman Reservasi aktif.');
    } catch (e) {
      toast.error(parseError(e).message);
    } finally { setSaving(false); nav('/pelanggan/aktif'); }
  };

  if (services.loading || staffRes.loading) return <Spinner />;
  if (services.error) return <ErrorState message={services.error} onRetry={services.reload} />;
  const maxDate = addDays(todayWIB(), salon.data?.salon.max_advance_days || 60);
  const hasSelection = selected.length > 0;

  return (
    <>
      <PageHeader title="Buat reservasi" subtitle="Pilih satu atau beberapa layanan, terapis, tanggal, dan jam yang tersedia." />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <h2 className="text-2xl">1. Layanan</h2>
            <p className="mb-3 mt-1 text-sm text-mist">Bisa pilih lebih dari satu (maks. {MAX_SERVICES}). Layanan dikerjakan berurutan oleh satu terapis.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {services.data.services.map((s) => {
                const on = serviceIds.includes(s.id);
                return (
                  <button key={s.id} onClick={() => toggle(s.id)} aria-pressed={on}
                    className={cx('rounded-2xl border p-4 text-left transition-colors', on ? 'border-rose-600 bg-blush-50' : 'border-blush-200 hover:bg-blush-50')}>
                    <div className="flex items-start justify-between gap-2"><span className="font-medium">{s.name}</span>{on && <Check className="h-4 w-4 text-rose-600" aria-hidden />}</div>
                    <p className="mt-1 text-xs text-mist">{s.category} · {s.duration_min} menit</p>
                    <p className="mt-1 text-sm text-rose-700">{rupiah(s.price)}</p>
                  </button>
                );
              })}
            </div>
          </Card>

          {hasSelection && (
            <>
              <Card>
                <h2 className="mb-3 text-2xl">2. Terapis</h2>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setStaffId(null)} aria-pressed={!staffId} className={cx('rounded-full border px-4 py-2 text-sm', !staffId ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>Tanpa preferensi</button>
                  {staffOptions.map((s) => (
                    <button key={s.id} onClick={() => setStaffId(s.id)} aria-pressed={staffId === s.id} className={cx('rounded-full border px-4 py-2 text-sm', staffId === s.id ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>{s.name}</button>
                  ))}
                </div>
                {staffOptions.length === 0 && <p className="mt-3 text-sm text-mist">Belum ada terapis yang menguasai semua layanan yang dipilih. Coba kurangi atau ganti layanan.</p>}
              </Card>

              <Card>
                <h2 className="mb-3 text-2xl">3. Tanggal & waktu</h2>
                <Field label="Tanggal" className="max-w-xs">
                  <DatePicker
                    min={todayWIB()}
                    max={maxDate}
                    value={date}
                    onChange={(val) => val && setDate(val)}
                    aria-label="Tanggal"
                  />
                </Field>
                <p className="mb-2 mt-4 text-sm font-medium">Waktu tersedia <span className="font-normal text-mist">(durasi total {totalDuration} menit)</span></p>
                {slotsLoading ? <Spinner label="Mencari slot…" /> : slotsError ? <ErrorState message={slotsError} onRetry={loadSlots} /> : slots.length === 0 ? (
                  <p className="rounded-xl bg-blush-50 p-4 text-sm text-mist">Tidak ada slot pada tanggal ini (salon tutup, libur, atau sudah penuh). Coba tanggal, terapis, atau kombinasi layanan lain.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                    {slots.map((s) => (
                      <button key={s.time} onClick={() => setTime(s.time)} aria-pressed={time === s.time}
                        className={cx('rounded-xl border px-2 py-2.5 text-sm', time === s.time ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>{s.time}</button>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h2 className="mb-3 text-2xl">4. Catatan (opsional)</h2>
                <Textarea maxLength={500} placeholder="Contoh: kulit sensitif, alergi produk tertentu…" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Catatan tambahan" />
              </Card>
            </>
          )}
        </div>

        <aside>
          <Card className="sticky top-6">
            <h2 className="text-2xl">Ringkasan</h2>
            {!hasSelection ? <p className="mt-3 text-sm text-mist">Pilih layanan untuk melihat ringkasan.</p> : (
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="mb-1 text-mist">Layanan ({selected.length})</dt>
                  <dd className="space-y-1">
                    {selected.map((s) => <div key={s.id} className="flex justify-between gap-3"><span>{s.name}</span><span className="shrink-0 text-mist">{rupiah(s.price)}</span></div>)}
                  </dd>
                </div>
                <Row k="Terapis" v={staff?.name || 'Ditentukan salon'} />
                <Row k="Tanggal" v={date ? formatDate(date) : '-'} />
                <Row k="Waktu" v={time || 'Belum dipilih'} />
                <Row k="Durasi total" v={`${totalDuration} menit`} />
                <div className="flex justify-between border-t border-blush-100 pt-3 text-base"><dt>Total</dt><dd className="font-display text-2xl text-rose-700">{rupiah(totalPrice)}</dd></div>
              </dl>
            )}
            <Button className="mt-5 w-full" disabled={!hasSelection || !time} onClick={() => setConfirmOpen(true)}><CalendarCheck className="h-4 w-4" />Konfirmasi reservasi</Button>
            <p className="mt-3 text-xs text-mist">Setelah reservasi dibuat, Anda diarahkan ke pembayaran online (Midtrans: QRIS, e-wallet, transfer bank, kartu). Bila ditutup, Anda bisa membayar kapan saja dari halaman Reservasi aktif.</p>
          </Card>
        </aside>
      </div>
      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} loading={saving} onConfirm={submit} confirmText="Ya, buat & bayar" title="Buat reservasi ini?"
        message={hasSelection ? `${selected.map((s) => s.name).join(', ')} pada ${formatDate(date)} pukul ${time}${staff ? ` bersama ${staff.name}` : ''}. Total ${rupiah(totalPrice)} (${totalDuration} menit).` : ''} />
    </>
  );
}

const Row = ({ k, v }) => <div className="flex justify-between gap-4"><dt className="text-mist">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
