import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  AlternativeRelationshipType,
  BulkImportMedicineRow,
  ManufacturerDto,
  MedicineAlternativeDto,
  MedicineCategoryDto,
  MedicineDto,
  MedicineSafetyWarningDto,
  MedicineUnitDto,
  PriceHistoryDto,
  SafetyWarningSeverity,
  SupplierDto,
} from '@pharmacy-erp/shared';
import {
  Camera,
  Download,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { BarcodeQrScannerModal } from '@/components/pos/BarcodeQrScannerModal';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { inventoryService } from '@/services/inventoryService';
import { pharmacyService } from '@/services/pharmacyService';
import { purchaseService } from '@/services/purchaseService';
import { formatNumber, formatPKR } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';

interface ConversionDraft {
  fromUnitId: string;
  toUnitId: string;
  conversionFactor: number;
  isDefaultSale: boolean;
}

export function MedicineInventoryPage() {
  const { t, lang } = useLocale();
  const { pushToast } = useToast();

  const [medicines, setMedicines] = useState<MedicineDto[]>([]);
  const [categories, setCategories] = useState<MedicineCategoryDto[]>([]);
  const [units, setUnits] = useState<MedicineUnitDto[]>([]);
  const [manufacturers, setManufacturers] = useState<ManufacturerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');

  // Add/Edit Medicine modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicineDto | null>(null);
  const [sku, setSku] = useState('');
  const [brandName, setBrandName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [manufacturerId, setManufacturerId] = useState('');
  const [newMfgName, setNewMfgName] = useState('');
  const [addingMfg, setAddingMfg] = useState(false);
  const [baseUnitId, setBaseUnitId] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [strength, setStrength] = useState('');
  const [barcode, setBarcode] = useState('');
  const [qrIdentifier, setQrIdentifier] = useState('');
  const [rackLocation, setRackLocation] = useState('');
  const [description, setDescription] = useState('');
  const [isControlledRx, setIsControlledRx] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [defaultPurchasePrice, setDefaultPurchasePrice] = useState('0');
  const [defaultRetailPrice, setDefaultRetailPrice] = useState('0');
  const [conversions, setConversions] = useState<ConversionDraft[]>([]);

  // Rate Management & Price History modal
  const [rateMed, setRateMed] = useState<MedicineDto | null>(null);
  const [rateHistory, setRateHistory] = useState<PriceHistoryDto[]>([]);
  const [ratePurchase, setRatePurchase] = useState('0');
  const [rateRetail, setRateRetail] = useState('0');
  const [rateWholesale, setRateWholesale] = useState('0');
  const [rateSpecial, setRateSpecial] = useState('0');
  const [rateReason, setRateReason] = useState('');

  // Bulk Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const handleInventoryScan = (code: string) => {
    const q = code.trim().toLowerCase();
    const match = medicines.find(
      (m) =>
        m.sku.toLowerCase() === q ||
        (m.barcode ?? '').toLowerCase() === q ||
        (m.qrIdentifier ?? '').toLowerCase() === q,
    );
    if (match) {
      setSearch(code.trim());
      pushToast(`Found: ${match.brandName}`, 'success');
      return;
    }
    openCreateModal();
    setBarcode(code.trim());
    setQrIdentifier(code.trim());
    pushToast(`New code scanned (${code.trim()}) — ready to add`, 'info');
  };

  // Clinical Alternatives, Safety Warnings & Preferred Supplier modal
  const [clinicalMed, setClinicalMed] = useState<MedicineDto | null>(null);
  const [alternatives, setAlternatives] = useState<MedicineAlternativeDto[]>([]);
  const [warnings, setWarnings] = useState<MedicineSafetyWarningDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [prefSupplierId, setPrefSupplierId] = useState('');
  const [altBrand, setAltBrand] = useState('');
  const [altGeneric, setAltGeneric] = useState('');
  const [altRel, setAltRel] = useState<AlternativeRelationshipType>('GENERIC_EQUIVALENT');
  const [altStrength, setAltStrength] = useState('');
  const [altForm, setAltForm] = useState('');
  const [altMfg, setAltMfg] = useState('');
  const [altVerified, setAltVerified] = useState(false);
  const [warnSeverity, setWarnSeverity] = useState<SafetyWarningSeverity>('CAUTION');
  const [warnTitle, setWarnTitle] = useState('');
  const [warnDetails, setWarnDetails] = useState('');
  const [warnSource, setWarnSource] = useState('DRAP / BNF Reference');

  const openClinicalModal = async (med: MedicineDto) => {
    setClinicalMed(med);
    setAltBrand('');
    setAltGeneric(med.genericName);
    setAltStrength(med.strength ?? '');
    setAltForm(med.dosageForm);
    setAltMfg('');
    setAltVerified(false);
    setWarnTitle('');
    setWarnDetails('');
    try {
      const [alts, warns, sups] = await Promise.all([
        pharmacyService.listAlternatives(med.id),
        pharmacyService.listWarnings(med.id, false),
        purchaseService.listSuppliers(),
      ]);
      setAlternatives(alts);
      setWarnings(warns);
      setSuppliers(sups);
    } catch {
      // ignore optional supplier list failures for cashiers
    }
  };

  const handleAddAlternative = async (e: FormEvent) => {
    e.preventDefault();
    if (!clinicalMed) return;
    try {
      await pharmacyService.createAlternative({
        medicineId: clinicalMed.id,
        alternativeBrandName: altBrand,
        alternativeGenericName: altGeneric,
        relationshipType: altRel,
        equivalentStrength: altStrength || null,
        dosageForm: altForm || null,
        manufacturerName: altMfg || null,
        isVerified: altVerified,
      });
      setAltBrand('');
      setAlternatives(await pharmacyService.listAlternatives(clinicalMed.id));
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleAddWarning = async (e: FormEvent) => {
    e.preventDefault();
    if (!clinicalMed) return;
    try {
      await pharmacyService.createWarning({
        medicineId: clinicalMed.id,
        severity: warnSeverity,
        title: warnTitle,
        details: warnDetails,
        referenceSource: warnSource,
        isActive: true,
      });
      setWarnTitle('');
      setWarnDetails('');
      setWarnings(await pharmacyService.listWarnings(clinicalMed.id, false));
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleSavePreferredSupplier = async () => {
    if (!clinicalMed) return;
    try {
      await pharmacyService.setPreferredSupplier(clinicalMed.id, prefSupplierId || null);
      pushToast(t('common.previewToast'), 'success');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [medList, catList, unitList, mfgList] = await Promise.all([
        inventoryService.listMedicines({ search: search || undefined, categoryId }),
        inventoryService.listCategories(),
        inventoryService.listUnits(),
        inventoryService.listManufacturers(),
      ]);
      setMedicines(medList);
      setCategories(catList);
      setUnits(unitList);
      setManufacturers(mfgList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : t('errorDescription'));
    } finally {
      setLoading(false);
    }
  }, [search, categoryId, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    setEditingMed(null);
    setSku('');
    setBrandName('');
    setGenericName('');
    setFormCategoryId(categories[0]?.id ?? '');
    setSubcategoryId('');
    setManufacturerId(manufacturers[0]?.id ?? '');
    setBaseUnitId(units[0]?.id ?? '');
    setDosageForm('Tablet');
    setStrength('');
    setBarcode('');
    setQrIdentifier('');
    setRackLocation('');
    setDescription('');
    setIsControlledRx(false);
    setIsActive(true);
    setDefaultPurchasePrice('0');
    setDefaultRetailPrice('0');
    setConversions([]);
    setFormOpen(true);
  };

  const openEditModal = (med: MedicineDto) => {
    setEditingMed(med);
    setSku(med.sku);
    setBrandName(med.brandName);
    setGenericName(med.genericName);
    setFormCategoryId(med.categoryId);
    setSubcategoryId(med.subcategoryId ?? '');
    setManufacturerId(med.manufacturerId);
    setBaseUnitId(med.baseUnitId);
    setDosageForm(med.dosageForm);
    setStrength(med.strength ?? '');
    setBarcode(med.barcode ?? '');
    setQrIdentifier(med.qrIdentifier ?? '');
    setRackLocation(med.rackLocation ?? '');
    setDescription(med.description ?? '');
    setIsControlledRx(med.isControlledRx);
    setIsActive(med.isActive);
    setDefaultPurchasePrice(String(med.defaultPurchasePrice));
    setDefaultRetailPrice(String(med.defaultRetailPrice));
    setConversions(
      med.unitConversions.map((uc) => ({
        fromUnitId: uc.fromUnitId,
        toUnitId: uc.toUnitId,
        conversionFactor: uc.conversionFactor,
        isDefaultSale: uc.isDefaultSale,
      })),
    );
    setFormOpen(true);
  };

  const handleSaveMedicine = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        sku,
        brandName,
        genericName,
        categoryId: formCategoryId,
        subcategoryId: subcategoryId || null,
        manufacturerId,
        baseUnitId,
        dosageForm,
        strength: strength || null,
        barcode: barcode || null,
        qrIdentifier: qrIdentifier || null,
        rackLocation: rackLocation || null,
        description: description || null,
        isControlledRx,
        isActive,
        reorderLevel: editingMed?.reorderLevel ?? 20,
        taxRate: editingMed?.taxRate ?? 0,
        defaultPurchasePrice: Number(defaultPurchasePrice),
        defaultRetailPrice: Number(defaultRetailPrice),
        defaultWholesalePrice: editingMed?.defaultWholesalePrice ?? 0,
        defaultSpecialPrice: editingMed?.defaultSpecialPrice ?? 0,
        unitConversions: conversions,
      };
      if (editingMed) {
        await inventoryService.updateMedicine(editingMed.id, payload);
      } else {
        await inventoryService.createMedicine(payload);
      }
      setFormOpen(false);
      pushToast(t('common.previewToast'), 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const openRatesModal = async (med: MedicineDto) => {
    setRateMed(med);
    setRatePurchase(String(med.defaultPurchasePrice));
    setRateRetail(String(med.defaultRetailPrice));
    setRateWholesale(String(med.defaultWholesalePrice));
    setRateSpecial(String(med.defaultSpecialPrice));
    setRateReason('');
    const hist = await inventoryService.getPriceHistory(med.id);
    setRateHistory(hist);
  };

  const handleSaveRates = async (e: FormEvent) => {
    e.preventDefault();
    if (!rateMed) return;
    try {
      await inventoryService.updateRates(rateMed.id, {
        purchasePrice: Number(ratePurchase),
        retailPrice: Number(rateRetail),
        wholesalePrice: Number(rateWholesale),
        specialPrice: Number(rateSpecial),
        reason: rateReason || 'Rate revision',
      });
      pushToast(t('common.previewToast'), 'success');
      setRateMed(null);
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleBulkImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows: BulkImportMedicineRow[] = lines.map((line) => {
      const [
        rowSku = '',
        rowBrand = '',
        rowGeneric = '',
        rowCat = '',
        rowMfg = '',
        rowUnit = 'TAB',
        rowForm = 'Tablet',
        rowStrength,
        rowBarcode,
        rowQr,
        rowRack,
        rowPurchase,
        rowRetail,
      ] = line.split(',').map((s) => s.trim());
      return {
        sku: rowSku,
        brandName: rowBrand,
        genericName: rowGeneric,
        categoryName: rowCat,
        manufacturerName: rowMfg,
        baseUnitCode: rowUnit,
        dosageForm: rowForm,
        strength: rowStrength || undefined,
        barcode: rowBarcode || undefined,
        qrIdentifier: rowQr || undefined,
        rackLocation: rowRack || undefined,
        isControlledRx: false,
        defaultPurchasePrice: Number(rowPurchase || 0),
        defaultRetailPrice: Number(rowRetail || 0),
      };
    });

    try {
      const result = await inventoryService.bulkImportMedicines(rows);
      pushToast(`Imported: ${result.importedCount}, Errors: ${result.errorCount}`, 'info');
      setImportOpen(false);
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Brand',
      'Generic',
      'Category',
      'Rack',
      'StockBase',
      'RetailPKR',
      'Margin%',
    ];
    const lines = medicines.map((m) =>
      [
        m.sku,
        `"${m.brandName}"`,
        `"${m.genericName}"`,
        `"${m.categoryName}"`,
        `"${m.rackLocation ?? ''}"`,
        m.computedStockBase,
        m.defaultRetailPrice,
        m.marginPercent,
      ].join(','),
    );
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'medicine-inventory.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: DataTableColumn<MedicineDto>[] = [
    {
      key: 'name',
      header: t('inventory.colMedicine'),
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-primary">
            <span>{r.brandName}</span>
            {r.isControlledRx && <Badge variant="danger">{t('inventory.rxBadge')}</Badge>}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {r.sku} · {r.dosageForm} {r.strength ?? ''}
          </div>
        </div>
      ),
    },
    { key: 'generic', header: t('inventory.colGeneric'), render: (r) => r.genericName },
    {
      key: 'category',
      header: t('inventory.colCategory'),
      render: (r) => (
        <span>
          {r.categoryName}
          {r.subcategoryName ? ` / ${r.subcategoryName}` : ''}
        </span>
      ),
    },
    { key: 'rack', header: t('inventory.colRack'), render: (r) => r.rackLocation ?? '-' },
    {
      key: 'stock',
      header: t('inventory.colStock'),
      render: (r) => `${formatNumber(r.computedStockBase, lang)} ${r.baseUnitCode}`,
    },
    {
      key: 'rates',
      header: t('inventory.colRates'),
      align: 'end',
      render: (r) => (
        <div>
          <div className="font-semibold text-primary">{formatPKR(r.defaultRetailPrice, lang)}</div>
          <div className="text-[11px] text-secondary">
            {t('inventory.marginLabel')}: {r.marginPercent}%
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: t('inventory.colStatus'),
      render: (r) => (
        <Badge variant={!r.isActive ? 'danger' : r.isLowStock ? 'warning' : 'success'}>
          {!r.isActive
            ? t('inventory.inactive')
            : r.isLowStock
              ? t('inventory.low')
              : t('inventory.healthy')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (r) => (
        <div className="flex justify-end gap-1">
          <Button variant="outline" size="sm" onClick={() => void openClinicalModal(r)}>
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEditModal(r)}>
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => void openRatesModal(r)}>
            <Tag className="h-3.5 w-3.5 text-secondary" />
          </Button>
        </div>
      ),
    },
  ];

  const parentCategories = categories.filter((c) => !c.parentId);
  const subCategories = categories.filter((c) => c.parentId === formCategoryId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('inventory.searchMedicine')}
              className="w-64 rounded-md border border-input bg-card py-1.5 pe-3 ps-8 text-[13px] focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-md border border-input bg-card px-3 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="ALL">{t('inventory.allCategories')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setScannerOpen(true)}>
            <Camera className="h-3.5 w-3.5" />
            <span>Scan QR / Barcode</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            <span>{t('inventory.exportCsv')}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            <span>{t('inventory.bulkImport')}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t('inventory.addMedicine')}</span>
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={medicines}
        rowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void loadAll()}
        onClearFilters={() => {
          setSearch('');
          setCategoryId('ALL');
        }}
      />

      {/* Add / Edit Medicine Modal */}
      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingMed ? t('inventory.editMedicine') : t('inventory.addMedicine')}
      >
        <form
          onSubmit={(e) => void handleSaveMedicine(e)}
          className="max-h-[75vh] space-y-3 overflow-y-auto text-xs"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-primary">{t('inventory.sku')}</label>
              <input
                required
                disabled={Boolean(editingMed)}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.brandName')}
              </label>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.genericName')}
              </label>
              <input
                required
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.manufacturer')}
              </label>
              <div className="flex gap-1.5">
                <select
                  value={manufacturerId}
                  onChange={(e) => setManufacturerId(e.target.value)}
                  className="flex-1 rounded border bg-card px-2.5 py-1.5"
                >
                  {manufacturers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddingMfg((v) => !v)}
                >
                  +
                </Button>
              </div>
              {addingMfg && (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    value={newMfgName}
                    onChange={(e) => setNewMfgName(e.target.value)}
                    placeholder="New Manufacturer (e.g. Abbott)"
                    className="flex-1 rounded border px-2 py-1 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      if (!newMfgName.trim()) return;
                      try {
                        const created = await inventoryService.createManufacturer(newMfgName.trim());
                        setManufacturers((prev) => [...prev, created]);
                        setManufacturerId(created.id);
                        setNewMfgName('');
                        setAddingMfg(false);
                        pushToast(t('common.previewToast'), 'success');
                      } catch (err) {
                        pushToast(
                          err instanceof ApiClientError ? err.message : t('errorTitle'),
                          'error',
                        );
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.category')}
              </label>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full rounded border bg-card px-2.5 py-1.5"
              >
                {parentCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.subcategory')}
              </label>
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                className="w-full rounded border bg-card px-2.5 py-1.5"
              >
                <option value="">-</option>
                {subCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.dosageForm')}
              </label>
              <input
                required
                value={dosageForm}
                onChange={(e) => setDosageForm(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.strength')}
              </label>
              <input
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.baseUnit')}
              </label>
              <select
                value={baseUnitId}
                onChange={(e) => setBaseUnitId(e.target.value)}
                className="w-full rounded border bg-card px-2.5 py-1.5"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.rackLocation')}
              </label>
              <input
                value={rackLocation}
                onChange={(e) => setRackLocation(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.barcode')}
              </label>
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.qrIdentifier')}
              </label>
              <input
                value={qrIdentifier}
                onChange={(e) => setQrIdentifier(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="flex items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={isControlledRx}
                onChange={(e) => setIsControlledRx(e.target.checked)}
              />
              <span>{t('inventory.rxRequired')}</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span>{t('inventory.activeStatus')}</span>
            </label>
          </div>

          <div className="border-t pt-2">
            <div className="mb-1.5 flex items-center justify-between font-semibold text-primary">
              <span>{t('inventory.unitConversions')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setConversions((prev) => [
                    ...prev,
                    {
                      fromUnitId: units[0]?.id ?? '',
                      toUnitId: baseUnitId,
                      conversionFactor: 10,
                      isDefaultSale: false,
                    },
                  ])
                }
              >
                {t('inventory.addConversion')}
              </Button>
            </div>
            {conversions.map((conv, idx) => (
              <div key={idx} className="mb-1.5 grid grid-cols-3 gap-2">
                <select
                  value={conv.fromUnitId}
                  onChange={(e) =>
                    setConversions((p) =>
                      p.map((c, i) => (i === idx ? { ...c, fromUnitId: e.target.value } : c)),
                    )
                  }
                  className="rounded border bg-card px-2 py-1"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={conv.conversionFactor}
                  onChange={(e) =>
                    setConversions((p) =>
                      p.map((c, i) =>
                        i === idx ? { ...c, conversionFactor: Number(e.target.value) } : c,
                      ),
                    )
                  }
                  className="rounded border px-2 py-1"
                />
                <select
                  value={conv.toUnitId}
                  onChange={(e) =>
                    setConversions((p) =>
                      p.map((c, i) => (i === idx ? { ...c, toUnitId: e.target.value } : c)),
                    )
                  }
                  className="rounded border bg-card px-2 py-1"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('inventory.saveChanges')}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Rate Management & Price History Modal */}
      <ModalDialog
        open={Boolean(rateMed)}
        onClose={() => setRateMed(null)}
        title={`${t('inventory.rateManagement')} — ${rateMed?.brandName ?? ''}`}
      >
        <form onSubmit={(e) => void handleSaveRates(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.purchasePrice')}
              </label>
              <input
                type="number"
                step="0.01"
                value={ratePurchase}
                onChange={(e) => setRatePurchase(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.retailPrice')}
              </label>
              <input
                type="number"
                step="0.01"
                value={rateRetail}
                onChange={(e) => setRateRetail(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.wholesalePrice')}
              </label>
              <input
                type="number"
                step="0.01"
                value={rateWholesale}
                onChange={(e) => setRateWholesale(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-primary">
                {t('inventory.specialPrice')}
              </label>
              <input
                type="number"
                step="0.01"
                value={rateSpecial}
                onChange={(e) => setRateSpecial(e.target.value)}
                className="w-full rounded border px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-primary">
              {t('inventory.rateReason')}
            </label>
            <input
              required
              value={rateReason}
              onChange={(e) => setRateReason(e.target.value)}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRateMed(null)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('inventory.saveChanges')}
            </Button>
          </div>
        </form>

        <div className="mt-4 border-t pt-3">
          <div className="mb-2 text-xs font-bold text-primary">{t('inventory.priceHistory')}</div>
          <div className="max-h-40 overflow-y-auto divide-y text-[11px]">
            {rateHistory.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-1.5">
                <div>
                  <span className="font-semibold">
                    {formatPKR(h.oldRetailPrice, lang)} → {formatPKR(h.newRetailPrice, lang)}
                  </span>
                  <span className="ms-2 text-muted-foreground">({h.marginPercent}%)</span>
                </div>
                <span className="text-muted-foreground">
                  {formatDisplayDate(h.createdAt, lang)} · {h.changedBy}
                </span>
              </div>
            ))}
          </div>
        </div>
      </ModalDialog>

      {/* Clinical Alternatives, Safety Warnings & Preferred Supplier Modal */}
      <ModalDialog
        open={Boolean(clinicalMed)}
        onClose={() => setClinicalMed(null)}
        title={`${t('pharmacy.alternativesTitle')} — ${clinicalMed?.brandName ?? ''}`}
      >
        {clinicalMed && (
          <div className="space-y-4 text-xs">
            <div className="rounded border border-amber-300 bg-amber-50 p-2.5 text-amber-950">
              {t('pharmacy.safetyDisclaimer')}
            </div>

            {suppliers.length > 0 && (
              <div className="flex flex-wrap items-end gap-2 rounded border p-2.5">
                <div className="flex-1">
                  <label className="mb-1 block font-semibold">
                    {t('pharmacy.preferredSupplier')}
                  </label>
                  <select
                    value={prefSupplierId}
                    onChange={(e) => setPrefSupplierId(e.target.value)}
                    className="w-full rounded border px-2 py-1"
                  >
                    <option value="">Auto (Latest Purchase)</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleSavePreferredSupplier()}
                >
                  {t('confirm')}
                </Button>
              </div>
            )}

            {/* Alternatives */}
            <div className="space-y-2 rounded border p-3">
              <div className="font-bold text-primary">Configured Alternatives</div>
              <div className="text-[11px] text-muted-foreground">
                {t('pharmacy.noAutoSubstitute')}
              </div>
              <div className="divide-y">
                {alternatives.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 py-1.5">
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-primary">
                        <span>{a.alternativeBrandName}</span>
                        <Badge variant={a.isVerified ? 'success' : 'warning'}>
                          {a.isVerified
                            ? t('pharmacy.verifiedEquivalent')
                            : t('pharmacy.unverifiedAlternative')}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {a.alternativeGenericName} · {a.equivalentStrength ?? '-'} ·{' '}
                        {a.dosageForm ?? '-'} · {a.manufacturerName ?? '-'}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await pharmacyService.verifyAlternative(a.id, !a.isVerified);
                          setAlternatives(await pharmacyService.listAlternatives(clinicalMed.id));
                        }}
                      >
                        {a.isVerified ? 'Unverify' : 'Verify'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await pharmacyService.deleteAlternative(a.id);
                          setAlternatives(await pharmacyService.listAlternatives(clinicalMed.id));
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => void handleAddAlternative(e)}
                className="grid gap-2 pt-2 sm:grid-cols-3"
              >
                <input
                  required
                  placeholder="Alternative Brand *"
                  value={altBrand}
                  onChange={(e) => setAltBrand(e.target.value)}
                  className="rounded border px-2 py-1"
                />
                <input
                  required
                  placeholder="Generic *"
                  value={altGeneric}
                  onChange={(e) => setAltGeneric(e.target.value)}
                  className="rounded border px-2 py-1"
                />
                <select
                  value={altRel}
                  onChange={(e) => setAltRel(e.target.value as AlternativeRelationshipType)}
                  className="rounded border px-2 py-1"
                >
                  <option value="GENERIC_EQUIVALENT">Generic Equivalent</option>
                  <option value="BRAND_ALTERNATIVE">Brand Alternative</option>
                  <option value="THERAPEUTIC_ALTERNATIVE">Therapeutic Alternative</option>
                </select>
                <input
                  placeholder="Strength"
                  value={altStrength}
                  onChange={(e) => setAltStrength(e.target.value)}
                  className="rounded border px-2 py-1"
                />
                <input
                  placeholder="Manufacturer"
                  value={altMfg}
                  onChange={(e) => setAltMfg(e.target.value)}
                  className="rounded border px-2 py-1"
                />
                <label className="flex items-center gap-1.5 px-1">
                  <input
                    type="checkbox"
                    checked={altVerified}
                    onChange={(e) => setAltVerified(e.target.checked)}
                  />
                  <span>{t('pharmacy.verifiedEquivalent')}</span>
                </label>
                <Button type="submit" size="sm" className="sm:col-span-3">
                  Add Alternative
                </Button>
              </form>
            </div>

            {/* Safety Warnings */}
            <div className="space-y-2 rounded border p-3">
              <div className="font-bold text-primary">Reference Safety Warnings</div>
              <div className="divide-y">
                {warnings.map((w) => (
                  <div key={w.id} className="flex items-center justify-between gap-2 py-1.5">
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Badge variant={w.severity === 'CRITICAL' ? 'danger' : 'warning'}>
                          {w.severity}
                        </Badge>
                        <span>{w.title}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {w.details} ({w.referenceSource})
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await pharmacyService.toggleWarning(w.id, !w.isActive);
                        setWarnings(await pharmacyService.listWarnings(clinicalMed.id, false));
                      }}
                    >
                      {w.isActive ? 'Active' : 'Inactive'}
                    </Button>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => void handleAddWarning(e)}
                className="grid gap-2 pt-2 sm:grid-cols-2"
              >
                <select
                  value={warnSeverity}
                  onChange={(e) => setWarnSeverity(e.target.value as SafetyWarningSeverity)}
                  className="rounded border px-2 py-1"
                >
                  <option value="INFO">INFO</option>
                  <option value="CAUTION">CAUTION</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
                <input
                  required
                  placeholder="Reference Source *"
                  value={warnSource}
                  onChange={(e) => setWarnSource(e.target.value)}
                  className="rounded border px-2 py-1"
                />
                <input
                  required
                  placeholder="Warning Title *"
                  value={warnTitle}
                  onChange={(e) => setWarnTitle(e.target.value)}
                  className="rounded border px-2 py-1 sm:col-span-2"
                />
                <input
                  required
                  placeholder="Informational Details *"
                  value={warnDetails}
                  onChange={(e) => setWarnDetails(e.target.value)}
                  className="rounded border px-2 py-1 sm:col-span-2"
                />
                <Button type="submit" size="sm" className="sm:col-span-2">
                  Add Reference Safety Warning
                </Button>
              </form>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Bulk Import Modal */}
      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={t('inventory.bulkImport')}
      >
        <div className="space-y-3 text-xs">
          <p className="text-muted-foreground">{t('inventory.bulkCsvHint')}</p>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded border p-2.5 font-mono text-[11px]"
            placeholder="PAN-500,Panadol 500mg,Paracetamol,Tablets,GSK Pakistan,TAB,Tablet,500mg,89610001,QR-PAN-500,A1,35,45"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setImportOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleBulkImport()}>
              {t('inventory.runImport')}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <BarcodeQrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleInventoryScan}
      />
    </div>
  );
}
