'use client';
import { ArrowLeft, ArrowRight, CalendarCheck, Check } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, parseError } from '../../api/client.js';
import DatePicker from '../../components/DatePicker.jsx';
import { Button, Card, ConfirmDialog, ErrorState, Field, PageHeader, Spinner, Textarea, cx } from '../../components/ui.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { addDays, formatDate, rupiah, todayWIB } from '../../lib/format.js';
import { payReservation } from '../../lib/midtrans/client.js';
import { useFetch } from '../../lib/useFetch.js';

const MAX_SERVICES = 5;
const STEPS = [
  { num: 1, label: 'Layanan' },
  { num: 2, label: 'Terapis' },
  { num: 3, label: 'Tanggal & Waktu' },
  { num: 4, label: 'Catatan' },
  { num: 5, label: 'Ringkasan' },
];

export default function NewReservation() {
  const toast = useToast();
  const router = useRouter();
  const nav = (to) => router.push(to);
  const params = useSearchParams();
  const services = useFetch('/services');
  const staffRes = useFetch('/staff');
  const salon = useFetch('/salon');
  const [step, setStep] = useState(1);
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
      if (e.response?.status === 409) {
        loadSlots();
        setStep(3);
      }
      setSaving(false);
      return;
    }
    toast.success(`Reservasi ${created.code} berhasil dibuat.`);
    setConfirmOpen(false);
    try {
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

  const canProceed = () => {
    if (step === 1) return hasSelection;
    if (step === 2) return staffOptions.length > 0;
    if (step === 3) return Boolean(date && time);
    return true;
  };

  const goNext = () => {
    if (!canProceed()) {
      if (step === 1) toast.error('Pilih minimal 1 layanan terlebih dahulu.');
      if (step === 2) toast.error('Tidak ada terapis tersedia untuk kombinasi layanan ini.');
      if (step === 3) toast.error('Pilih tanggal dan jam reservasi terlebih dahulu.');
      return;
    }
    setStep((s) => Math.min(5, s + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setStep((s) => Math.max(1, s - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <PageHeader title="Buat reservasi" subtitle="Ikuti langkah-langkah di bawah untuk menyelesaikan pemesanan Anda." />

      <div className="mx-auto max-w-5xl">
        {/* Progress Stepper Minimalis */}
        <nav aria-label="Tahapan reservasi" className="mx-auto mb-6 max-w-2xl px-2">
          <div className="flex items-center">
            {STEPS.map((s, idx) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num;
              return (
                <Fragment key={s.num}>
                  <button
                    type="button"
                    disabled={!isDone}
                    onClick={() => isDone && setStep(s.num)}
                    className={cx(
                      'group relative flex flex-col items-center focus:outline-none',
                      isDone ? 'cursor-pointer' : 'cursor-default'
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all',
                        isCurrent && 'bg-rose-600 text-white ring-4 ring-rose-100',
                        isDone && 'bg-rose-600 text-white group-hover:bg-rose-700',
                        !isCurrent && !isDone && 'border border-blush-200 bg-white text-mist'
                      )}
                    >
                      {isDone ? <Check className="h-3.5 w-3.5" aria-hidden /> : s.num}
                    </span>
                    <span
                      className={cx(
                        'mt-1.5 whitespace-nowrap text-xs transition-colors',
                        isCurrent ? 'font-semibold text-rose-700' : isDone ? 'font-medium text-ink' : 'text-mist'
                      )}
                    >
                      {s.label}
                    </span>
                  </button>

                  {idx < STEPS.length - 1 && (
                    <div
                      className={cx(
                        'mx-2 mb-5 h-0.5 flex-1 rounded-full transition-colors',
                        step > s.num ? 'bg-rose-600' : 'bg-blush-200'
                      )}
                    />
                  )}
                </Fragment>
              );
            })}
          </div>
        </nav>

        {/* Halaman 1: Pilih Layanan (3 Kolom Ringkas Tanpa Scroll) */}
        {step === 1 && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-2xl">1. Pilih Layanan</h2>
            <p className="mb-3 mt-1 text-sm text-mist">Bisa pilih lebih dari satu (maks. {MAX_SERVICES}). Layanan dikerjakan berurutan oleh satu terapis.</p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {services.data.services.map((s) => {
                const on = serviceIds.includes(s.id);
                return (
                  <button key={s.id} type="button" onClick={() => toggle(s.id)} aria-pressed={on}
                    className={cx('rounded-xl border px-3.5 py-3 text-left transition-colors', on ? 'border-rose-600 bg-blush-50' : 'border-blush-200 hover:bg-blush-50')}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium leading-snug">{s.name}</span>
                      {on && <Check className="h-4 w-4 shrink-0 text-rose-600" aria-hidden />}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-mist">{s.category} · {s.duration_min} mnt</span>
                      <span className="font-medium text-rose-700">{rupiah(s.price)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-blush-100 pt-3.5">
              <p className="text-sm text-mist">
                {hasSelection ? <>Total sementara: <b className="text-rose-700">{rupiah(totalPrice)}</b> ({totalDuration} menit)</> : 'Pilih minimal 1 layanan untuk lanjut'}
              </p>
              <Button type="button" disabled={!canProceed()} onClick={goNext}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {/* Halaman 2: Pilih Terapis */}
        {step === 2 && (
          <Card className="mx-auto max-w-3xl">
            <h2 className="text-2xl">2. Pilih Terapis</h2>
            <p className="mb-4 mt-1 text-sm text-mist">Pilih terapis yang tersedia untuk mengerjakan semua layanan pilihan Anda, atau pilih tanpa preferensi.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setStaffId(null)} aria-pressed={!staffId}
                className={cx('rounded-full border px-4 py-2 text-sm transition-colors', !staffId ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>
                Tanpa preferensi
              </button>
              {staffOptions.map((s) => (
                <button key={s.id} type="button" onClick={() => setStaffId(s.id)} aria-pressed={staffId === s.id}
                  className={cx('rounded-full border px-4 py-2 text-sm transition-colors', staffId === s.id ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>
                  {s.name}
                </button>
              ))}
            </div>
            {staffOptions.length === 0 && (
              <p className="mt-3 rounded-xl bg-blush-50 p-4 text-sm text-mist">
                Belum ada terapis yang menguasai semua layanan yang dipilih. Silakan kembali ke langkah sebelumnya untuk mengurangi atau mengganti layanan.
              </p>
            )}
            <div className="mt-6 flex items-center justify-between border-t border-blush-100 pt-4">
              <Button type="button" variant="outline" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button type="button" disabled={!canProceed()} onClick={goNext}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {/* Halaman 3: Pilih Tanggal & Waktu */}
        {step === 3 && (
          <Card className="mx-auto max-w-3xl">
            <h2 className="text-2xl">3. Pilih Tanggal & Waktu</h2>
            <p className="mb-4 mt-1 text-sm text-mist">Tentukan tanggal kedatangan dan jam mulai perawatan Anda.</p>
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
                  <button key={s.time} type="button" onClick={() => setTime(s.time)} aria-pressed={time === s.time}
                    className={cx('rounded-xl border px-2 py-2.5 text-sm transition-colors', time === s.time ? 'border-rose-600 bg-rose-600 text-white' : 'border-blush-200 hover:bg-blush-50')}>
                    {s.time}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-6 flex items-center justify-between border-t border-blush-100 pt-4">
              <Button type="button" variant="outline" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button type="button" disabled={!canProceed()} onClick={goNext}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {/* Halaman 4: Catatan (Opsional) */}
        {step === 4 && (
          <Card className="mx-auto max-w-3xl">
            <h2 className="text-2xl">4. Catatan (opsional)</h2>
            <p className="mb-4 mt-1 text-sm text-mist">Tambahkan informasi khusus untuk terapis jika diperlukan, atau langsung lanjut ke ringkasan.</p>
            <Textarea
              rows={4}
              maxLength={500}
              placeholder="Contoh: kulit sensitif, alergi produk tertentu…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              aria-label="Catatan tambahan"
            />
            <p className="mt-1.5 text-right text-xs text-mist">{notes.length}/500 karakter</p>
            <div className="mt-6 flex items-center justify-between border-t border-blush-100 pt-4">
              <Button type="button" variant="outline" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button type="button" onClick={goNext}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {/* Halaman 5: Ringkasan & Konfirmasi */}
        {step === 5 && (
          <Card className="mx-auto max-w-3xl">
            <h2 className="text-2xl">Ringkasan Reservasi</h2>
            <p className="mt-1 text-sm text-mist">Periksa kembali detail pesanan Anda sebelum melanjutkan ke pembayaran.</p>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="rounded-xl bg-blush-50/70 p-4">
                <dt className="mb-2 font-medium text-mist">Layanan ({selected.length})</dt>
                <dd className="space-y-1.5">
                  {selected.map((s) => (
                    <div key={s.id} className="flex justify-between gap-3">
                      <span>{s.name} <span className="text-xs text-mist">({s.duration_min} menit)</span></span>
                      <span className="shrink-0 font-medium">{rupiah(s.price)}</span>
                    </div>
                  ))}
                </dd>
              </div>
              <Row k="Terapis" v={staff?.name || 'Ditentukan salon'} />
              <Row k="Tanggal" v={date ? formatDate(date) : '-'} />
              <Row k="Waktu" v={time || 'Belum dipilih'} />
              <Row k="Durasi total" v={`${totalDuration} menit`} />
              {notes.trim() && <Row k="Catatan" v={notes.trim()} />}
              <div className="flex items-baseline justify-between border-t border-blush-100 pt-4 text-base">
                <dt className="font-medium">Total Pembayaran</dt>
                <dd className="font-display text-2xl text-rose-700">{rupiah(totalPrice)}</dd>
              </div>
            </dl>

            <p className="mt-4 rounded-xl bg-blush-50 p-3 text-xs text-mist">
              Setelah reservasi dibuat, Anda diarahkan ke pembayaran online (Midtrans: QRIS, e-wallet, transfer bank, kartu). Bila ditutup, Anda bisa membayar kapan saja dari halaman Reservasi aktif.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-blush-100 pt-4">
              <Button type="button" variant="outline" onClick={goBack}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button type="button" disabled={!hasSelection || !time} onClick={() => setConfirmOpen(true)}>
                <CalendarCheck className="h-4 w-4" /> Konfirmasi reservasi
              </Button>
            </div>
          </Card>
        )}
      </div>

      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} loading={saving} onConfirm={submit} confirmText="Ya, buat & bayar" title="Buat reservasi ini?"
        message={hasSelection ? `${selected.map((s) => s.name).join(', ')} pada ${formatDate(date)} pukul ${time}${staff ? ` bersama ${staff.name}` : ''}. Total ${rupiah(totalPrice)} (${totalDuration} menit).` : ''} />
    </>
  );
}

const Row = ({ k, v }) => <div className="flex justify-between gap-4"><dt className="text-mist">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;