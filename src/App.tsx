import React, { useEffect, useMemo, useState } from 'react';
import { AppProvider, useApp } from './app/providers/AppContext';
import { AppShell } from './app/layouts/AppShell';
import { AuthScreens } from './features/authentication/AuthScreens';
import { OperationalAttentionPage, SuperAdminDashboard } from './features/dashboard/SuperAdminDashboard';
import {
  CreateEnterprisePage,
  EnterpriseDetailWorkspace,
  EnterpriseDirectoryPage,
} from './features/enterprises/EnterprisesFeature';
import {
  BusinessCategoriesPage,
  CreateIndustryPage,
  IndustriesFeature,
} from './features/industries/IndustriesFeature';
import { MidrocHeadOfficeFeature } from './features/brands/MidrocHeadOfficeFeature';
import { SheratonBrandFeature } from './features/brands/SheratonBrandFeature';
import { BrandPublicListingPage, CreatePublicListingPage } from './features/brands/BrandPublicListingFeature';
import {
  BrandAdminDesignViewPage,
  HeadOfficeDesignStudioPage,
  SuperAdminBrandDesignsPage,
} from './features/brands/BrandDesignStudioFeature';
import { BranchDetailPage, CreateBranchPage, HaileResortFeature } from './features/branches/HaileResortFeature';
import { apiRequest } from './services/api';
import { StagioniWorkspaceFeature } from './features/listings/StagioniWorkspaceFeature';
import {
  AdministratorsFeature,
  InviteAdministratorPage,
} from './features/administrators/AdministratorsFeature';
import { SubscriptionsFeature } from './features/subscriptions/SubscriptionsFeature';
import { DocumentUploadPage, DocumentsFeature } from './features/documents/DocumentsFeature';
import {
  ActivityLogPage,
  AuditLogsPage,
  PlatformLinkingRequestsPage,
  SecurityCenterPage,
} from './features/audit/AuditAndActivityFeature';
import { AccountSettingsPage, HelpDocumentationPage } from './features/settings/SettingsAndHelpFeature';
import { SolarIcon } from './components/ui/SolarIcon';
import type { UserProfile } from './types/domain';

function getHomeRouteForUser(user: UserProfile): string {
  const p = user.primaryAssignment;
  if (!p || p.role === 'super_admin') return '/platform/dashboard';
  if (p.role === 'enterprise_head_office_admin' && p.enterpriseId) {
    return `/enterprise/${p.enterpriseId}/dashboard`;
  }
  if (p.role === 'brand_admin' && p.brandId) {
    return `/brand/${p.brandId}/dashboard`;
  }
  if (p.role === 'listing_manager' && p.listingId) {
    return `/listing/${p.listingId}/dashboard`;
  }
  if (p.role === 'branch_manager' && p.enterpriseId) {
    return p.branchId
      ? `/enterprise/${p.enterpriseId}/branches/${p.branchId}`
      : `/enterprise/${p.enterpriseId}/branches`;
  }
  return '/account/profile';
}

const AccessRestrictedView: React.FC<{ homeRoute: string; onReturn: (to: string) => void }> = ({
  homeRoute,
  onReturn,
}) => (
  <div className="max-w-lg mx-auto my-14 p-8 rounded-2xl bg-surface border border-line text-center">
    <div className="w-14 h-14 mx-auto rounded-2xl bg-danger/10 border border-danger/25 flex items-center justify-center text-danger mb-5">
      <SolarIcon name="shield-warning" active size={28} />
    </div>
    <h1 className="font-editorial text-3xl text-ink">Access Restricted</h1>
    <p className="mt-2.5 text-sm text-muted leading-relaxed">
      This route lies outside your assigned workspace boundary. Multi-tenant data isolation prevents viewing or modifying records outside your authorized enterprise, brand, or listing scope.
    </p>
    <div className="mt-6">
      <button
        type="button"
        onClick={() => onReturn(homeRoute)}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
      >
        <SolarIcon name="home-2" active size={17} />
        <span>Return to Authorized Workspace</span>
      </button>
    </div>
  </div>
);

const WorkspaceRouter: React.FC = () => {
  const { user, loadingAuth, authViewMode, route, navigate } = useApp();

  const cleanPath = useMemo(() => {
    const p = route.split('?')[0].replace(/\/+$/, '');
    return p || '/';
  }, [route]);

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-surface border border-line flex items-center justify-center text-accent">
            <SolarIcon name="buildings-2" active size={24} />
          </div>
          <p className="font-editorial text-2xl text-ink">Meridian Enterprise</p>
          <p className="text-xs text-muted">Initializing workspace session...</p>
        </div>
      </div>
    );
  }

  if (!user || authViewMode !== 'app') {
    return <AuthScreens />;
  }

  const homeRoute = getHomeRouteForUser(user);
  const isSuperAdmin = user.assignments.some((a) => a.role === 'super_admin');
  const goCreateEnterprise = () => navigate('/platform/enterprises/new');

  const canViewEnterpriseUi = (entId: string) =>
    isSuperAdmin ||
    user.assignments.some(
      (a) => (a.scopeType === 'enterprise' || a.scopeType === 'branch') && a.enterpriseId === entId
    );

  const canViewBrandUi = (brandId: string) =>
    isSuperAdmin ||
    user.assignments.some(
      (a) =>
        (a.scopeType === 'brand' && a.brandId === brandId) ||
        a.scopeType === 'enterprise' ||
        a.scopeType === 'branch'
    );

  const canViewListingUi = (listingId: string) =>
    isSuperAdmin ||
    user.assignments.some(
      (a) =>
        (a.scopeType === 'listing' && a.listingId === listingId) ||
        a.scopeType === 'brand' ||
        a.scopeType === 'enterprise'
    );

  const renderContent = (): React.ReactNode => {
    const parts = cleanPath.split('/').filter(Boolean);

    // Root fallback
    if (parts.length === 0) {
      if (isSuperAdmin) {
        return <SuperAdminDashboard onOpenCreateEnterprise={goCreateEnterprise} />;
      }
      navigate(homeRoute);
      return null;
    }

    // 1. Account & Help routes (accessible to all authenticated roles)
    if (parts[0] === 'account') {
      const sub = parts[1] || 'profile';
      if (sub === 'help') return <HelpDocumentationPage />;
      if (['profile', 'security', 'appearance', 'notifications', 'preferences'].includes(sub)) {
        return <AccountSettingsPage initialTab={sub as any} />;
      }
      return <AccountSettingsPage initialTab="profile" />;
    }

    // 2. Super Admin Platform routes (/platform/*)
    if (parts[0] === 'platform') {
      if (!isSuperAdmin) {
        return <AccessRestrictedView homeRoute={homeRoute} onReturn={navigate} />;
      }

      const section = parts[1] || 'dashboard';
      if (section === 'dashboard') {
        return <SuperAdminDashboard onOpenCreateEnterprise={goCreateEnterprise} />;
      }
      if (section === 'enterprises') {
        const sub = parts[2];
        if (!sub) {
          return <EnterpriseDirectoryPage initialType={null} onOpenCreate={goCreateEnterprise} />;
        }
        if (sub === 'new') {
          return <CreateEnterprisePage />;
        }
        if (sub === 'holding-groups') {
          return <EnterpriseDirectoryPage initialType="holding_group" onOpenCreate={goCreateEnterprise} />;
        }
        if (sub === 'single-enterprises') {
          return <EnterpriseDirectoryPage initialType="single_enterprise" onOpenCreate={goCreateEnterprise} />;
        }
        return <EnterpriseDetailWorkspace enterpriseId={sub} />;
      }
      if (section === 'industries') {
        if (parts[2] === 'new') return <CreateIndustryPage />;
        return <IndustriesFeature />;
      }
      if (section === 'categories') return <BusinessCategoriesPage />;
      if (section === 'administrators') {
        if (parts[2] === 'new') return <InviteAdministratorPage />;
        return <AdministratorsFeature />;
      }
      if (section === 'subscriptions') return <SubscriptionsFeature />;
      if (section === 'documents') {
        if (parts[2] === 'new') return <DocumentUploadPage />;
        return <DocumentsFeature />;
      }
      if (section === 'linking-requests') return <PlatformLinkingRequestsPage />;
      if (section === 'attention') return <OperationalAttentionPage />;
      if (section === 'brand-designs') return <SuperAdminBrandDesignsPage />;
      if (section === 'audit-logs') return <AuditLogsPage />;
      if (section === 'security') return <SecurityCenterPage />;

      return <SuperAdminDashboard onOpenCreateEnterprise={goCreateEnterprise} />;
    }

    // 3. Enterprise Head Office routes (/enterprise/:id/*)
    if (parts[0] === 'enterprise' && parts[1]) {
      const enterpriseId = parts[1];
      const section = parts[2] || 'dashboard';
      const subAction = parts[3];

      if (!canViewEnterpriseUi(enterpriseId)) {
        return <AccessRestrictedView homeRoute={homeRoute} onReturn={navigate} />;
      }

      if (section === 'administrators') {
        if (subAction === 'new') {
          return <InviteAdministratorPage scopedEnterpriseId={enterpriseId} />;
        }
        return (
          <AdministratorsFeature
            scopedEnterpriseId={enterpriseId}
            kicker="Enterprise People"
            title="Enterprise Administrators"
            subtitle="Invite and manage brand administrators, branch managers, and listing managers within your enterprise."
          />
        );
      }
      if (section === 'documents') {
        if (subAction === 'new') {
          return <DocumentUploadPage scopedEnterpriseId={enterpriseId} />;
        }
        return (
          <DocumentsFeature
            scopedEnterpriseId={enterpriseId}
            title="Enterprise Contracts & Documents"
            subtitle="Manage master contracts, version renewals, operating licenses, and corporate files for your enterprise."
          />
        );
      }
      if (section === 'branches' && subAction === 'new') {
        return <CreateBranchPage enterpriseId={enterpriseId} />;
      }
      if (section === 'branches' && subAction && subAction !== 'new') {
        return <BranchDetailPage enterpriseId={enterpriseId} branchId={subAction} />;
      }
      if (section === 'design-builder') {
        return <HeadOfficeDesignStudioPage enterpriseId={enterpriseId} />;
      }
      if (section === 'activity') {
        return <ActivityLogPage title="Enterprise Activity Log" />;
      }

      const singleEnterpriseSections = [
        'brand-overview',
        'brand-profile',
        'branches',
        'headquarters',
        'services',
      ];
      const matchingEnterpriseAssignment = user.assignments.find((a) => a.enterpriseId === enterpriseId);
      const inferredSingle =
        enterpriseId === 'ent-haile' ||
        matchingEnterpriseAssignment?.enterpriseType === 'single_enterprise' ||
        matchingEnterpriseAssignment?.role === 'branch_manager' ||
        singleEnterpriseSections.includes(section);

      return (
        <EnterpriseWorkspaceResolver
          enterpriseId={enterpriseId}
          section={section}
          knownEnterpriseType={matchingEnterpriseAssignment?.enterpriseType ?? undefined}
          inferredSingle={inferredSingle}
        />
      );
    }

    // 4. Brand Admin routes (/brand/:id/*)
    if (parts[0] === 'brand' && parts[1]) {
      const brandId = parts[1];
      const section = parts[2] || 'dashboard';
      const subAction = parts[3];

      if (!canViewBrandUi(brandId)) {
        return <AccessRestrictedView homeRoute={homeRoute} onReturn={navigate} />;
      }

      if (section === 'administrators') {
        if (subAction === 'new') {
          return <InviteAdministratorPage scopedBrandId={brandId} />;
        }
        return (
          <AdministratorsFeature
            scopedBrandId={brandId}
            kicker="Brand Management"
            title="Venue Managers"
            subtitle="Provision and manage operators for your brand's owned brands."
          />
        );
      }
      if (section === 'public-listing') {
        if (subAction === 'new') return <CreatePublicListingPage brandId={brandId} />;
        if (subAction === 'edit') return <CreatePublicListingPage brandId={brandId} editMode />;
        return <BrandPublicListingPage brandId={brandId} />;
      }
      if (section === 'design') {
        return <BrandAdminDesignViewPage brandId={brandId} />;
      }
      if (section === 'activity') {
        return <ActivityLogPage title="Brand Activity Log" />;
      }

      const validBrand = ['dashboard', 'profile', 'listings', 'linked-businesses', 'reports'];
      const resolved = (validBrand.includes(section) ? section : 'dashboard') as
        | 'dashboard'
        | 'profile'
        | 'listings'
        | 'linked-businesses'
        | 'reports';
      return <SheratonBrandFeature brandId={brandId} section={resolved} />;
    }

    // 5. Listing Manager routes (/listing/:id/*)
    if (parts[0] === 'listing' && parts[1]) {
      const listingId = parts[1];
      const section = parts[2] || 'dashboard';

      if (!canViewListingUi(listingId)) {
        return <AccessRestrictedView homeRoute={homeRoute} onReturn={navigate} />;
      }

      if (section === 'activity') {
        return <ActivityLogPage title="Restaurant Activity Log" />;
      }

      const validListing = ['dashboard', 'profile', 'menu', 'reservations', 'hours', 'performance'];
      const resolved = (validListing.includes(section) ? section : 'dashboard') as
        | 'dashboard'
        | 'profile'
        | 'menu'
        | 'reservations'
        | 'hours'
        | 'performance';
      return <StagioniWorkspaceFeature listingId={listingId} section={resolved} />;
    }

    return <AccessRestrictedView homeRoute={homeRoute} onReturn={navigate} />;
  };

  return <AppShell>{renderContent()}</AppShell>;
};

/**
 * Resolves whether an `/enterprise/:id/*` workspace should render the Single Enterprise
 * branch suite or the Holding Group Head Office suite. Falls back to fetching `/enterprises/:id`
 * when a Super Admin drills into an enterprise not present in their own `assignments`.
 */
function EnterpriseWorkspaceResolver({
  enterpriseId,
  section,
  knownEnterpriseType,
  inferredSingle,
}: {
  enterpriseId: string;
  section: string;
  knownEnterpriseType?: string;
  inferredSingle: boolean;
}) {
  const [resolvedType, setResolvedType] = useState<string | null>(knownEnterpriseType || null);

  useEffect(() => {
    if (knownEnterpriseType) {
      setResolvedType(knownEnterpriseType);
      return;
    }
    let cancelled = false;
    apiRequest<{ enterprise: { type: string } }>(`/enterprises/${enterpriseId}`)
      .then((res) => {
        if (!cancelled && res.enterprise?.type) {
          setResolvedType(res.enterprise.type);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enterpriseId, knownEnterpriseType]);

  const isSingle = inferredSingle || resolvedType === 'single_enterprise';

  if (isSingle) {
    const validHaile = [
      'dashboard',
      'brand-overview',
      'brand-profile',
      'branches',
      'headquarters',
      'services',
      'reports',
    ];
    const resolved = (validHaile.includes(section) ? section : 'dashboard') as
      | 'dashboard'
      | 'brand-overview'
      | 'brand-profile'
      | 'branches'
      | 'headquarters'
      | 'services'
      | 'reports';
    return <HaileResortFeature enterpriseId={enterpriseId} section={resolved} />;
  }

  const validMidroc = ['dashboard', 'brands', 'listings', 'linked-businesses', 'reports'];
  const resolved = (validMidroc.includes(section) ? section : 'dashboard') as
    | 'dashboard'
    | 'brands'
    | 'listings'
    | 'linked-businesses'
    | 'reports';
  return <MidrocHeadOfficeFeature enterpriseId={enterpriseId} section={resolved} />;
}

export function App() {
  return (
    <AppProvider>
      <WorkspaceRouter />
    </AppProvider>
  );
}

export default App;
