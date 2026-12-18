import { useState } from 'react';
import type { SaleInvoiceDto } from '@pharmacy-erp/shared';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

export type PrintFormat = '58mm' | '80mm' | 'A4';

interface InvoicePrintModalProps {
  invoice: SaleInvoiceDto | null;
  onClose: () => void;
}

export function InvoicePrintModal({ invoice, onClose }: InvoicePrintModalProps) {
  const { t, lang } = useLocale();
  const { playSound } = usePreferences();
  const [format, setFormat] = useState<PrintFormat>('80mm');

  if (!invoice) return null;

  const formatClass =
    format === '58mm'
      ? 'print-58mm max-w-[230px]'
      : format === '80mm'
        ? 'print-80mm max-w-[320px]'
        : 'print-a4 w-full';

  return (
    <ModalDialog open={Boolean(invoice)} onClose={onClose} title={invoice.invoiceNo}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div className="flex gap-1.5">
            <Button
              variant={format === '58mm' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFormat('58mm')}
            >
              {t('pos.format58')}
            </Button>
            <Button
              variant={format === '80mm' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFormat('80mm')}
            >
              {t('pos.format80')}
            </Button>
            <Button
              variant={format === 'A4' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFormat('A4')}
            >
              {t('pos.formatA4')}
            </Button>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              playSound('print');
              window.print();
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t('pos.printNow')}</span>
          </Button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto bg-slate-50 p-3">
          <div
            className={`print-invoice-root mx-auto rounded border bg-white p-4 text-xs text-slate-900 ${formatClass}`}
          >
            <div className="border-b pb-2 text-center">
              <div className="text-sm font-bold">{invoice.branchName}</div>
              {invoice.branchAddress && <div className="text-[11px]">{invoice.branchAddress}</div>}
              {invoice.branchPhone && <div className="text-[11px]">Tel: {invoice.branchPhone}</div>}
              {invoice.branchLicenseNo && (
                <div className="text-[10px]">Lic: {invoice.branchLicenseNo}</div>
              )}
            </div>

            <div className="my-2 space-y-0.5 border-b pb-2 text-[11px]">
              <div className="flex justify-between">
                <span>Invoice:</span>
                <strong>{invoice.invoiceNo}</strong>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{formatDisplayDate(invoice.saleDate, lang, 'DD-MMM-YYYY')}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span>{invoice.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span>{invoice.cashierName}</span>
              </div>
            </div>

            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b">
                  <th className="py-1 text-start">Item / Batch</th>
                  <th className="py-1 text-end">Qty</th>
                  <th className="py-1 text-end">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-1">
                      <div className="font-semibold">{item.medicineName}</div>
                      {item.batches.map((b) => (
                        <div key={b.batchId} className="text-[10px] text-slate-600">
                          {b.batchNumber} · Exp {b.expiryDate} ({b.quantityBase})
                        </div>
                      ))}
                    </td>
                    <td className="py-1 text-end">
                      {item.quantitySold} {item.unitCode}
                    </td>
                    <td className="py-1 text-end">{formatPKR(item.totalPrice, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-2 space-y-1 border-t pt-2 text-[11px]">
              <div className="flex justify-between">
                <span>{t('pos.subtotal')}</span>
                <span>{formatPKR(invoice.subtotal, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('pos.invoiceDiscount')}</span>
                <span>-{formatPKR(invoice.discount, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('pos.taxAmount')}</span>
                <span>{formatPKR(invoice.tax, lang)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 text-xs font-bold">
                <span>{t('pos.totalPayable')}</span>
                <span>{formatPKR(invoice.totalAmount, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('pos.paidAmount')}</span>
                <span>{formatPKR(invoice.paidAmount, lang)}</span>
              </div>
              {invoice.remainingBalance > 0 && (
                <div className="flex justify-between font-semibold text-red-700">
                  <span>{t('pos.remainingBalance')}</span>
                  <span>{formatPKR(invoice.remainingBalance, lang)}</span>
                </div>
              )}
            </div>

            {invoice.payments.length > 0 && (
              <div className="mt-2 border-t pt-1.5 text-[10px] text-slate-600">
                {invoice.payments.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>{p.paymentMethod}</span>
                    <span>{formatPKR(p.amount, lang)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
