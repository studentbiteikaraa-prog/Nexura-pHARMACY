import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { MedicineCategoryDto, MedicineUnitDto } from '@pharmacy-erp/shared';
import { Plus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { useToast } from '@/contexts/ToastContext';
import { ApiClientError } from '@/services/apiClient';
import { inventoryService } from '@/services/inventoryService';

export function CategoriesUnitsPage() {
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [categories, setCategories] = useState<MedicineCategoryDto[]>([]);
  const [units, setUnits] = useState<MedicineUnitDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [nameUr, setNameUr] = useState('');
  const [parentId, setParentId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [c, u] = await Promise.all([
        inventoryService.listCategories(),
        inventoryService.listUnits(),
      ]);
      setCategories(c);
      setUnits(u);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await inventoryService.createCategory({
        name,
        nameUr: nameUr || null,
        parentId: parentId || null,
        isActive: true,
      });
      setModalOpen(false);
      setName('');
      setNameUr('');
      setParentId('');
      pushToast(t('common.previewToast'), 'success');
      await loadData();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : t('errorTitle'), 'error');
    }
  };

  const columns: DataTableColumn<MedicineCategoryDto>[] = [
    {
      key: 'name',
      header: t('categoriesPage.categoryName'),
      render: (r) => <strong>{r.name}</strong>,
    },
    { key: 'nameUr', header: t('categoriesPage.categoryNameUr'), render: (r) => r.nameUr ?? '-' },
    {
      key: 'type',
      header: t('inventory.colStatus'),
      render: (r) => (
        <Badge variant={r.parentId ? 'info' : 'success'}>
          {r.parentId ? t('inventory.subcategory') : t('inventory.category')}
        </Badge>
      ),
    },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>{t('categoriesPage.addCategory')}</span>
          </Button>
        </div>
        <DataTable columns={columns} rows={categories} rowKey={(r) => r.id} loading={loading} />
      </div>

      <Card className="shadow-sm">
        <CardHeader className="border-b py-3">
          <CardTitle className="text-sm font-bold text-primary">
            {t('categoriesPage.unitsTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-4 pt-1 text-xs">
          {units.map((u) => (
            <div key={u.id} className="flex items-center justify-between py-2">
              <span className="font-semibold text-primary">{u.name}</span>
              <Badge variant="info">{u.code}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('categoriesPage.addCategory')}
      >
        <form onSubmit={(e) => void handleCreateCategory(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-primary">
              {t('categoriesPage.categoryName')}
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-primary">
              {t('categoriesPage.categoryNameUr')}
            </label>
            <input
              value={nameUr}
              onChange={(e) => setNameUr(e.target.value)}
              className="w-full rounded border px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-primary">
              {t('categoriesPage.parentCategory')}
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full rounded border bg-card px-2.5 py-1.5"
            >
              <option value="">-</option>
              {categories
                .filter((c) => !c.parentId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="secondary" size="sm">
              {t('inventory.saveChanges')}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
