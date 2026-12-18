import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PERMISSIONS } from '@pharmacy-erp/shared';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LocaleProvider } from '@/contexts/LocaleContext';
import { PreferencesProvider } from '@/contexts/PreferencesContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AdminLayout } from '@/layouts/AdminLayout';
import { CashierLayout } from '@/layouts/CashierLayout';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AuditLogsPage } from '@/pages/admin/AuditLogsPage';
import { UserManagementPage } from '@/pages/admin/UserManagementPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { SecuritySettingsPage } from '@/pages/auth/SecuritySettingsPage';
import { CashierDashboardPage } from '@/pages/cashier/CashierDashboardPage';
import { BatchExpiryPage } from '@/pages/inventory/BatchExpiryPage';
import { CategoriesUnitsPage } from '@/pages/inventory/CategoriesUnitsPage';
import { MedicineInventoryPage } from '@/pages/inventory/MedicineInventoryPage';
import { NotificationsPage } from '@/pages/pharmacy/NotificationsPage';
import { PrescriptionsPage } from '@/pages/pharmacy/PrescriptionsPage';
import { SettingsPage } from '@/pages/pharmacy/SettingsPage';
import { CustomersPage } from '@/pages/parties/CustomersPage';
import { SuppliersPage } from '@/pages/parties/SuppliersPage';
import { PurchasesPage } from '@/pages/purchases/PurchasesPage';
import { StaffManagementPage } from '@/pages/hr/StaffManagementPage';
import { AttendancePage } from '@/pages/hr/AttendancePage';
import { PayrollPage } from '@/pages/hr/PayrollPage';
import { ExpensesPage } from '@/pages/finance/ExpensesPage';
import { AccountsPage } from '@/pages/finance/AccountsPage';
import { FinancialReportsPage } from '@/pages/finance/FinancialReportsPage';
import { PosWorkspacePage } from '@/pages/pos/PosWorkspacePage';
import { SalesHistoryPage } from '@/pages/pos/SalesHistoryPage';
import { SalesReturnsPage } from '@/pages/pos/SalesReturnsPage';
import { ShiftClosingPage } from '@/pages/pos/ShiftClosingPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading workspace...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return user.permissions.includes(PERMISSIONS.DASHBOARD_ADMIN) ? (
    <Navigate to="/admin" replace />
  ) : (
    <Navigate to="/cashier" replace />
  );
}

export function App() {
  return (
    <LocaleProvider>
      <AuthProvider>
        <PreferencesProvider>
          <ToastProvider>
            <BrowserRouter>
            <Routes>
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Protected Admin Console (20 Navigation Modules + Security/Users) */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.DASHBOARD_ADMIN}>
                    <AdminLayout titleKey="nav.dashboard">
                      <AdminDashboardPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/medicines"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.MEDICINE_VIEW}>
                    <AdminLayout titleKey="nav.medicines">
                      <MedicineInventoryPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/inventory"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.MEDICINE_VIEW}>
                    <AdminLayout titleKey="nav.inventory">
                      <BatchExpiryPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/categories"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.MEDICINE_VIEW}>
                    <AdminLayout titleKey="nav.categories">
                      <CategoriesUnitsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/batches-expiry"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.MEDICINE_VIEW}>
                    <AdminLayout titleKey="nav.batchesExpiry">
                      <BatchExpiryPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/pos"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_CREATE}>
                    <AdminLayout titleKey="nav.pos">
                      <PosWorkspacePage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.USERS_MANAGE}>
                    <AdminLayout titleKey="nav.users">
                      <UserManagementPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.AUDIT_VIEW}>
                    <AdminLayout titleKey="nav.auditLogs">
                      <AuditLogsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/security"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.DASHBOARD_ADMIN}>
                    <AdminLayout titleKey="accountSecurity">
                      <SecuritySettingsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />

              {/* Remaining Admin Module Routes */}
              <Route
                path="/admin/sales"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_HISTORY_VIEW}>
                    <AdminLayout titleKey="nav.sales">
                      <SalesHistoryPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/customers"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.CUSTOMERS_MANAGE}>
                    <AdminLayout titleKey="nav.customers">
                      <CustomersPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/purchases"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.PURCHASE_CREATE}>
                    <AdminLayout titleKey="nav.purchases">
                      <PurchasesPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/suppliers"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SUPPLIERS_MANAGE}>
                    <AdminLayout titleKey="nav.suppliers">
                      <SuppliersPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/staff"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.PAYROLL_VIEW}>
                    <AdminLayout titleKey="nav.staff">
                      <StaffManagementPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/attendance"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.PAYROLL_VIEW}>
                    <AdminLayout titleKey="nav.attendance">
                      <AttendancePage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/payroll"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.PAYROLL_VIEW}>
                    <AdminLayout titleKey="nav.payroll">
                      <PayrollPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/expenses"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.EXPENSES_VIEW}>
                    <AdminLayout titleKey="nav.expenses">
                      <ExpensesPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/accounts"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.EXPENSES_VIEW}>
                    <AdminLayout titleKey="nav.accounts">
                      <AccountsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.REPORTS_PROFIT}>
                    <AdminLayout titleKey="nav.reports">
                      <FinancialReportsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/prescriptions"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.MEDICINE_VIEW}>
                    <AdminLayout titleKey="nav.prescriptions">
                      <PrescriptionsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/notifications"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.DASHBOARD_ADMIN}>
                    <AdminLayout titleKey="nav.notifications">
                      <NotificationsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SETTINGS_MANAGE}>
                    <AdminLayout titleKey="nav.settings">
                      <SettingsPage />
                    </AdminLayout>
                  </ProtectedRoute>
                }
              />

              {/* Protected Cashier Workspace */}
              <Route
                path="/cashier"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_CREATE}>
                    <CashierLayout titleKey="nav.pos">
                      <CashierDashboardPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/pos"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_CREATE}>
                    <CashierLayout titleKey="nav.newSale">
                      <PosWorkspacePage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/security"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_CREATE}>
                    <CashierLayout titleKey="accountSecurity">
                      <SecuritySettingsPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/history"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_HISTORY_VIEW}>
                    <CashierLayout titleKey="nav.salesHistory">
                      <SalesHistoryPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/customers"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.CUSTOMERS_MANAGE}>
                    <CashierLayout titleKey="nav.customers">
                      <CustomersPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/returns"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SALES_RETURN}>
                    <CashierLayout titleKey="nav.salesReturns">
                      <SalesReturnsPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/cashier/shift"
                element={
                  <ProtectedRoute requiredPermission={PERMISSIONS.SHIFT_CLOSE}>
                    <CashierLayout titleKey="nav.shiftClosing">
                      <ShiftClosingPage />
                    </CashierLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </PreferencesProvider>
    </AuthProvider>
  </LocaleProvider>
  );
}

export default App;
