import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  CustomerDto,
  MedicineDto,
  PrescriptionDto,
  SaleInvoiceDto,
} from '@pharmacy-erp/shared';
import { FileText, Link2, Plus, Search, Trash2 } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { inventoryService } from '@/services/inventoryService';
import { pharmacyService } from '@/services/pharmacyService';
import { posService } from '@/services/posService';
import { formatDisplayDate } from '@/utils/date';

interface RxDraftItem {
  medicineId: string;
  dosage: string;
  durationDays: string;
  quantity: string;
  notes: string;
}

export function PrescriptionsPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [prescriptions, setPrescriptions] = useState<PrescriptionDto[]>([]);
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [medicines, setMedicines] = useState<MedicineDto[]>([]);
  const [eligibleSales, setEligibleSales] = useState<SaleInvoiceDto[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [referenceNo, setReferenceNo] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [doctorLicense, setDoctorLicense] = useState('');
  const [prescribedAt, setPrescribedAt] = useState(new Date().toISOString().slice(0, 10));
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<RxDraftItem[]>([
    { medicineId: '', dosage: '1+0+1', durationDays: '5', quantity: '10', notes: '' },
  ]);

  const [attachTarget, setAttachTarget] = useState<PrescriptionDto | null>(null);
  const [attachSaleId, setAttachSaleId] = useState('');

  const [viewRx, setViewRx] = useState<PrescriptionDto | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rxRows, custList, medList, salesList] = await Promise.all([
        pharmacyService.listPrescriptions({ search: search || undefined }),
        posService.listCustomers(),
        inventoryService.listMedicines(),
        posService.listSales('COMPLETED'),
      ]);
      setPrescriptions(rxRows);
      setCustomers(custList);
      setMedicines(medList);
      setEligibleSales(salesList);
      if (medList[0]) {
        setItems((prev) =>
          prev.map((it) => (it.medicineId ? it : { ...it, medicineId: medList[0]!.id })),
        );
      }
      if (salesList[0] && !attachSaleId) {
        setAttachSaleId(salesList[0].id);
      }
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    } finally {
      setLoading(false);
    }
  }, [attachSaleId, pushToast, search, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 150 * 1024) {
      pushToast('Please select a prescription image under 150 KB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await pharmacyService.createPrescription({
        referenceNo: referenceNo.trim() || undefined,
        customerId: customerId || null,
        patientName,
        doctorName,
        doctorLicense: doctorLicense || null,
        notes: notes || null,
        imageUrl: imageUrl || null,
        prescribedAt,
        items: items.map((it) => ({
          medicineId: it.medicineId,
          dosage: it.dosage,
          durationDays: it.durationDays ? Number(it.durationDays) : null,
          quantity: Number(it.quantity),
          notes: it.notes || null,
        })),
      });
      setCreateOpen(false);
      setReferenceNo('');
      setPatientName('');
      setDoctorName('');
      setDoctorLicense('');
      setImageUrl('');
      setNotes('');
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleAttachSale = async (e: FormEvent) => {
    e.preventDefault();
    if (!attachTarget || !attachSaleId) return;
    try {
      await pharmacyService.attachPrescriptionToSale(attachTarget.id, attachSaleId);
      setAttachTarget(null);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<PrescriptionDto>[] = [
    {
      key: 'ref',
      header: t('pharmacy.rxReference'),
      render: (r) => <span className="font-mono font-semibold text-primary">{r.referenceNo}</span>,
    },
    {
      key: 'date',
      header: t('pharmacy.prescribedDate'),
      render: (r) => formatDisplayDate(r.prescribedAt, lang),
    },
    {
      key: 'patient',
      header: t('pharmacy.patientName'),
      render: (r) => (
        <div>
          <div className="font-medium text-primary">{r.patientName}</div>
          {r.customerName && (
            <div className="text-[11px] text-muted-foreground">{r.customerName}</div>
          )}
        </div>
      ),
    },
    {
      key: 'doctor',
      header: t('pharmacy.doctorName'),
      render: (r) => (
        <div>
          <div>{r.doctorName}</div>
          {r.doctorLicense && (
            <div className="text-[11px] text-muted-foreground">{r.doctorLicense}</div>
          )}
        </div>
      ),
    },
    {
      key: 'items',
      header: t('nav.medicines'),
      render: (r) => `${r.items.length} ${t('nav.medicines')}`,
    },
    {
      key: 'sale',
      header: t('pharmacy.attachedInvoice'),
      render: (r) =>
        r.invoiceNo ? (
          <Badge variant="success">{r.invoiceNo}</Badge>
        ) : (
          <Badge variant="warning">{t('pharmacy.unattached')}</Badge>
        ),
    },
    {
      key: 'actions',
      header: '',
      render: (r) => (
        <div className="flex gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => setViewRx(r)}>
            <FileText className="h-3.5 w-3.5" />
          </Button>
          {!r.saleId && (
            <Button type="button" variant="outline" size="sm" onClick={() => setAttachTarget(r)}>
              <Link2 className="h-3.5 w-3.5" />
              {t('pharmacy.attachToSale')}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900">
        {t('pharmacy.rxDisclaimer')}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-9 w-full rounded-md border bg-white pe-3 ps-9 text-xs"
          />
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          {t('pharmacy.newPrescription')}
        </Button>
      </div>

      <Card>
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">{t('nav.prescriptions')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            rows={prescriptions}
            rowKey={(r) => r.id}
            loading={loading}
          />
        </CardContent>
      </Card>

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('pharmacy.newPrescription')}
      >
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.rxReference')}</label>
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Auto-generated if empty"
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.prescribedDate')}</label>
              <input
                type="date"
                required
                value={prescribedAt}
                onChange={(e) => setPrescribedAt(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('nav.customers')}</label>
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const found = customers.find((c) => c.id === id);
                  if (found && !patientName) setPatientName(found.name);
                }}
                className="w-full rounded border px-2.5 py-1.5"
              >
                <option value="">Walk-in Patient</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.patientName')} *</label>
              <input
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.doctorName')} *</label>
              <input
                required
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.doctorLicense')}</label>
              <input
                value={doctorLicense}
                onChange={(e) => setDoctorLicense(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="space-y-2 rounded border bg-muted/30 p-3">
            <div className="flex items-center justify-between font-semibold text-primary">
              <span>{t('nav.medicines')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      medicineId: medicines[0]?.id ?? '',
                      dosage: '1+0+1',
                      durationDays: '5',
                      quantity: '10',
                      notes: '',
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
            </div>
            {items.map((row, idx) => (
              <div key={idx} className="grid items-center gap-2 sm:grid-cols-12">
                <select
                  required
                  value={row.medicineId}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, medicineId: e.target.value } : x)),
                    )
                  }
                  className="rounded border px-2 py-1 sm:col-span-5"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.brandName} ({m.genericName})
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Dosage"
                  value={row.dosage}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, dosage: e.target.value } : x)),
                    )
                  }
                  className="rounded border px-2 py-1 sm:col-span-3"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Days"
                  value={row.durationDays}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, durationDays: e.target.value } : x)),
                    )
                  }
                  className="rounded border px-2 py-1 sm:col-span-1"
                />
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Qty"
                  value={row.quantity}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)),
                    )
                  }
                  className="rounded border px-2 py-1 sm:col-span-2"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={items.length === 1}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="sm:col-span-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.rxDocument')}</label>
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or upload below"
                className="mb-1.5 w-full rounded border px-2.5 py-1.5"
              />
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
                className="w-full text-[11px]"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">{t('pharmacy.rxNotes')}</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit">{t('confirm')}</Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title={t('pharmacy.attachToSale')}
      >
        <form onSubmit={handleAttachSale} className="space-y-3 text-xs">
          <p className="text-muted-foreground">
            {attachTarget?.referenceNo} — {attachTarget?.patientName}
          </p>
          <select
            required
            value={attachSaleId}
            onChange={(e) => setAttachSaleId(e.target.value)}
            className="w-full rounded border px-2.5 py-1.5"
          >
            {eligibleSales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.invoiceNo} · {s.customerName} · PKR {s.totalAmount}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAttachTarget(null)}>
              {t('cancel')}
            </Button>
            <Button type="submit">{t('confirm')}</Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(viewRx)}
        onClose={() => setViewRx(null)}
        title={viewRx?.referenceNo ?? t('nav.prescriptions')}
      >
        {viewRx && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded border bg-muted/30 p-3">
              <div>
                <span className="text-muted-foreground">{t('pharmacy.patientName')}: </span>
                <strong>{viewRx.patientName}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">{t('pharmacy.doctorName')}: </span>
                <strong>{viewRx.doctorName}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">{t('pharmacy.prescribedDate')}: </span>
                {formatDisplayDate(viewRx.prescribedAt, lang)}
              </div>
              <div>
                <span className="text-muted-foreground">{t('pharmacy.attachedInvoice')}: </span>
                {viewRx.invoiceNo ?? t('pharmacy.unattached')}
              </div>
            </div>

            {viewRx.notes && (
              <div className="rounded border p-2.5">
                <div className="font-semibold text-primary">{t('pharmacy.rxNotes')}</div>
                <p className="mt-1 text-muted-foreground">{viewRx.notes}</p>
              </div>
            )}

            <div className="divide-y rounded border">
              {viewRx.items.map((it) => (
                <div key={it.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <div className="font-semibold text-primary">{it.brandName}</div>
                    <div className="text-[11px] text-muted-foreground">{it.dosage}</div>
                  </div>
                  <div className="text-end font-mono">
                    Qty {it.quantity}
                    {it.durationDays ? ` · ${it.durationDays}d` : ''}
                  </div>
                </div>
              ))}
            </div>

            {viewRx.imageUrl && viewRx.imageUrl.startsWith('data:image') && (
              <img
                src={viewRx.imageUrl}
                alt={viewRx.referenceNo}
                className="max-h-56 w-full rounded border object-contain"
              />
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
