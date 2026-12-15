import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { API_CONFIG } from './core/api/api.config';
import { devResetAvailable } from './core/dev/dev-data-reset.service';
import { authGuard } from './core/guards/auth.guard';
import { customerAreaGuard, guestOnlyGuard, partnerGuard, roleSelectGuard, staffGuard, tailorGuard } from './core/guards/role.guard';
import { tailorProfileCompleteGuard, tailorRegisterGuard } from './features/tailor/guards/tailor-profile.guard';

const staffList = () => import('./features/measurements/pages/staff-management/staff-list/staff-list.page').then((m) => m.StaffListPage);
const staffForm = () => import('./features/measurements/pages/staff-management/staff-form/staff-form.page').then((m) => m.StaffFormPage);
const staffDetail = () => import('./features/measurements/pages/staff-management/staff-detail/staff-detail.page').then((m) => m.StaffDetailPage);

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },
  {
    path: 'login',
    canActivate: [guestOnlyGuard],
    loadComponent: () =>
      import('./features/auth/pages/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'home',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/home/pages/home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'fabrics',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/products/pages/fabric-list/fabric-list.page').then(
        (m) => m.FabricListPage
      ),
  },
  {
    path: 'tailors',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/booking/pages/tailor-list/tailor-list.page').then(
        (m) => m.TailorListPage
      ),
  },
  {
    path: 'otp',
    loadComponent: () =>
      import('./features/auth/pages/otp/otp.page').then((m) => m.OtpPage),
  },
  {
    path: 'articles/:id/fabrics/:fabricId',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/products/pages/article-details/article-details.page').then(
        (m) => m.ArticleDetailsPage
      ),
  },
  {
    path: 'articles/:id',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/products/pages/articles/articles.page').then(
        (m) => m.ArticlesPage
      ),
  },
  {
    path: 'articles',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/products/pages/articles/articles.page').then(
        (m) => m.ArticlesPage
      ),
  },
  {
    path: 'bag',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/shopping-bag/pages/shopping-bag/shopping-bag.page').then((m) => m.ShoppingBagPage),
  },
  {
    path: 'addresses',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/address-book/address-book.page').then((m) => m.AddressBookPage),
  },
  {
    path: 'checkout/review',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/checkout/pages/order-review/order-review.page').then((m) => m.OrderReviewPage),
  },
  {
    path: 'orders',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/orders/pages/my-orders/my-orders.page').then((m) => m.MyOrdersPage),
  },
  {
    path: 'orders/:id',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/orders/pages/order-details/order-details.page').then((m) => m.OrderDetailsPage),
  },
  {
    path: 'orders/:id/measurements/:tailorOrderId/:itemId',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/measurements/pages/item-measurements/item-measurements.page').then((m) => m.ItemMeasurementsPage),
  },
  {
    path: 'orders/:id/confirmation',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/checkout/pages/order-confirmation/order-confirmation.page').then(
        (m) => m.OrderConfirmationPage
      ),
  },
  {
    path: 'account',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/account-menu/account-menu.page').then((m) => m.AccountMenuPage),
  },
  {
    path: 'account/profile',
    canActivate: [customerAreaGuard, authGuard],
    loadComponent: () =>
      import('./features/customer/pages/profile/profile.page').then((m) => m.ProfilePage),
  },
  {
    path: 'account/measurements',
    canActivate: [customerAreaGuard, authGuard],
    loadComponent: () =>
      import('./features/customer/pages/measurements/measurements.page').then((m) => m.MeasurementsPage),
  },
  {
    path: 'account/measurements/new',
    canActivate: [customerAreaGuard, authGuard],
    loadComponent: () =>
      import('./features/customer/pages/measurement-form/measurement-form.page').then((m) => m.MeasurementFormPage),
  },
  {
    path: 'account/measurements/:id',
    canActivate: [customerAreaGuard, authGuard],
    loadComponent: () =>
      import('./features/customer/pages/measurement-form/measurement-form.page').then((m) => m.MeasurementFormPage),
  },
  {
    path: 'account/payments',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/payments/pages/payments/payments.page').then((m) => m.PaymentsPage),
  },
  {
    path: 'account/notifications',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/notifications/notifications.page').then((m) => m.NotificationsPage),
  },
  {
    path: 'account/help',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/help-support/help-support.page').then((m) => m.HelpSupportPage),
  },
  {
    path: 'account/help/complaint',
    canActivate: [customerAreaGuard, authGuard],
    loadComponent: () =>
      import('./features/customer/pages/complaint/complaint.page').then((m) => m.ComplaintPage),
  },
  {
    path: 'account/settings',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/settings/settings.page').then((m) => m.SettingsPage),
  },
  {
    path: 'account/privacy',
    canActivate: [customerAreaGuard],
    loadComponent: () =>
      import('./features/customer/pages/privacy-legal/privacy-legal.page').then((m) => m.PrivacyLegalPage),
  },
  {
    path: 'account/legal/:id',
    loadComponent: () =>
      import('./features/customer/pages/legal-document/legal-document.page').then((m) => m.LegalDocumentPage),
  },
  {
    path: 'select-role',
    canActivate: [roleSelectGuard],
    loadComponent: () =>
      import('./features/auth/pages/role-select/role-select.page').then((m) => m.RoleSelectPage),
  },
  {
    path: 'tailor',
    redirectTo: 'tailor/dashboard',
    pathMatch: 'full',
  },
  {
    // Tailor profile setup: after "Continue as Tailor" (TAILOR role, acting as tailor); resumes a saved draft.
    path: 'tailor/register',
    canActivate: [tailorRegisterGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-profile-setup/tailor-profile-setup.page').then((m) => m.TailorProfileSetupPage),
  },
  {
    // The completed tailor profile and shop, edited in the same form.
    path: 'tailor/profile',
    canActivate: [tailorGuard],
    data: { mode: 'edit' },
    loadComponent: () =>
      import('./features/tailor/pages/tailor-profile-setup/tailor-profile-setup.page').then((m) => m.TailorProfileSetupPage),
  },
  { path: 'staff', redirectTo: 'staff/dashboard', pathMatch: 'full' },
  {
    path: 'staff/dashboard',
    canActivate: [staffGuard],
    loadComponent: () => import('./features/measurements/pages/staff-dashboard/staff-dashboard.page').then((m) => m.StaffDashboardPage),
  },
  {
    path: 'staff/completed',
    canActivate: [staffGuard],
    data: { view: 'completed' },
    loadComponent: () => import('./features/measurements/pages/staff-visits/staff-visits.page').then((m) => m.StaffVisitsPage),
  },
  {
    path: 'staff/profile',
    canActivate: [staffGuard],
    loadComponent: () => import('./features/measurements/pages/staff-profile/staff-profile.page').then((m) => m.StaffProfilePage),
  },
  {
    path: 'staff/notifications',
    canActivate: [staffGuard],
    loadComponent: () => import('./features/measurements/pages/staff-notifications/staff-notifications.page').then((m) => m.StaffNotificationsPage),
  },
  {
    path: 'staff/visits',
    canActivate: [staffGuard],
    loadComponent: () => import('./features/measurements/pages/staff-visits/staff-visits.page').then((m) => m.StaffVisitsPage),
  },
  {
    path: 'staff/visits/:id',
    canActivate: [staffGuard],
    loadComponent: () =>
      import('./features/measurements/pages/staff-visit-detail/staff-visit-detail.page').then((m) => m.StaffVisitDetailPage),
  },
  {
    path: 'staff/visits/:id/items/:itemId/measure',
    canActivate: [staffGuard],
    loadComponent: () => import('./features/measurements/pages/staff-measure/staff-measure.page').then((m) => m.StaffMeasurePage),
  },
  {
    path: 'tailor/dashboard',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-dashboard/tailor-dashboard.page').then((m) => m.TailorDashboardPage),
  },
  {
    path: 'tailor/orders',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-orders/tailor-orders.page').then((m) => m.TailorOrdersPage),
  },
  {
    // Only the tailor approves submitted measurements or asks for a correction.
    path: 'tailor/orders/:id/items/:itemId/review',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () => import('./features/tailor/pages/tailor-measurement-review/tailor-measurement-review.page').then((m) => m.TailorMeasurementReviewPage),
  },
  {
    path: 'tailor/orders/:id/items/:itemId/measure',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    data: { collector: 'tailor' },
    loadComponent: () => import('./features/measurements/pages/staff-measure/staff-measure.page').then((m) => m.StaffMeasurePage),
  },
  {
    path: 'tailor/orders/:id',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-order-detail/tailor-order-detail.page').then((m) => m.TailorOrderDetailPage),
  },
  {
    path: 'tailor/work',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-work/tailor-work.page').then((m) => m.TailorWorkPage),
  },
  {
    path: 'tailor/earnings',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-earnings/tailor-earnings.page').then((m) => m.TailorEarningsPage),
  },
  {
    path: 'tailor/menu',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-menu/tailor-menu.page').then((m) => m.TailorMenuPage),
  },
  {
    path: 'tailor/availability',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-availability/tailor-availability.page').then((m) => m.TailorAvailabilityPage),
  },
  {
    path: 'tailor/pricing',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-pricing/tailor-pricing.page').then((m) => m.TailorPricingPage),
  },
  // Staff Management (tailor): the same screens as the partner company's, by route data.
  { path: 'tailor/staff', canActivate: [tailorGuard, tailorProfileCompleteGuard], data: { scope: 'tailor' }, loadComponent: staffList },
  { path: 'tailor/staff/new', canActivate: [tailorGuard, tailorProfileCompleteGuard], data: { scope: 'tailor' }, loadComponent: staffForm },
  { path: 'tailor/staff/:id', canActivate: [tailorGuard, tailorProfileCompleteGuard], data: { scope: 'tailor' }, loadComponent: staffDetail },
  { path: 'tailor/staff/:id/edit', canActivate: [tailorGuard, tailorProfileCompleteGuard], data: { scope: 'tailor' }, loadComponent: staffForm },
  // Third-party measurement company (THIRD_PARTY_COMPANY).
  { path: 'partner', redirectTo: 'partner/dashboard', pathMatch: 'full' },
  {
    path: 'partner/dashboard',
    canActivate: [partnerGuard],
    loadComponent: () => import('./features/measurements/pages/partner/partner-dashboard/partner-dashboard.page').then((m) => m.PartnerDashboardPage),
  },
  {
    path: 'partner/jobs',
    canActivate: [partnerGuard],
    loadComponent: () => import('./features/measurements/pages/partner/partner-jobs/partner-jobs.page').then((m) => m.PartnerJobsPage),
  },
  {
    path: 'partner/company',
    canActivate: [partnerGuard],
    loadComponent: () => import('./features/measurements/pages/partner/partner-company/partner-company.page').then((m) => m.PartnerCompanyPage),
  },
  { path: 'partner/staff', canActivate: [partnerGuard], data: { scope: 'partner' }, loadComponent: staffList },
  { path: 'partner/staff/new', canActivate: [partnerGuard], data: { scope: 'partner' }, loadComponent: staffForm },
  { path: 'partner/staff/:id', canActivate: [partnerGuard], data: { scope: 'partner' }, loadComponent: staffDetail },
  { path: 'partner/staff/:id/edit', canActivate: [partnerGuard], data: { scope: 'partner' }, loadComponent: staffForm },
  {
    path: 'tailor/notifications',
    canActivate: [tailorGuard, tailorProfileCompleteGuard],
    loadComponent: () =>
      import('./features/tailor/pages/tailor-notifications/tailor-notifications.page').then((m) => m.TailorNotificationsPage),
  },
  {
    // Development only: clear transactional test data (no route at all in production / with the real API).
    path: 'dev/reset-data',
    canMatch: [() => devResetAvailable(inject(API_CONFIG))],
    loadComponent: () => import('./features/dev/pages/reset-data/reset-data.page').then((m) => m.ResetDataPage),
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];


