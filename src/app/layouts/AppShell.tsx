import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../providers/AppContext';
import { apiRequest } from '../../services/api';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { CommandPalette } from '../../components/navigation/CommandPalette';
import { RoleTutorialModal } from '../../components/feedback/RoleTutorialModal';
import { formatDateTime, getRoleIcon, RoleIconLabel, useLockBodyScroll } from '../../components/ui/Primitives';
import type { RoleType, SwitchableWorkspaceOption, ThemePreference } from '../../types/domain';

function inferRoleFromLabel(label: string): RoleType {
  const l = label.toLowerCase();
  if (l.includes('super')) return 'super_admin';
  if (l.includes('head office') || l.includes('single enterprise')) return 'enterprise_head_office_admin';
  if (l.includes('brand')) return 'brand_admin';
  if (l.includes('branch')) return 'branch_manager';
  return 'listing_manager';
}

interface NavItem {
  label: string;
  route: string;
  icon: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function buildNavForUser(
  role?: string,
  enterpriseId?: string | null,
  brandId?: string | null,
  listingId?: string | null,
  enterpriseType?: 'holding_group' | 'single_enterprise' | null,
  scopeName?: string | null,
  branchId?: string | null
): NavGroup[] {
  // Section 5.1: Super Admin
  if (role === 'super_admin') {
    return [
      {
        title: 'Overview',
        items: [
          { label: 'Dashboard', route: '/platform/dashboard', icon: 'home-2' },
          { label: 'Operational Attention', route: '/platform/attention', icon: 'shield-warning' },
        ],
      },
      {
        title: 'Organization',
        items: [
          { label: 'Enterprises', route: '/platform/enterprises', icon: 'buildings-2' },
          { label: 'Administrators', route: '/platform/administrators', icon: 'users-group-two-rounded' },
          { label: 'Industries', route: '/platform/industries', icon: 'widget-2' },
          { label: 'Business Categories', route: '/platform/categories', icon: 'layers-minimalistic' },
        ],
      },
      {
        title: 'Operations',
        items: [
          { label: 'Subscriptions & Billing', route: '/platform/subscriptions', icon: 'card' },
          { label: 'Documents', route: '/platform/documents', icon: 'folder-with-files' },
          { label: 'Linking Requests', route: '/platform/linking-requests', icon: 'link-round' },
          { label: 'Brand Designs', route: '/platform/brand-designs', icon: 'pallete-2' },
        ],
      },
      {
        title: 'Governance',
        items: [
          { label: 'Audit Logs', route: '/platform/audit-logs', icon: 'shield-check' },
          { label: 'Security Center', route: '/platform/security', icon: 'lock-keyhole' },
        ],
      },
      {
        title: 'System',
        items: [
          { label: 'Settings', route: '/account/profile', icon: 'settings' },
          { label: 'Help & Documentation', route: '/account/help', icon: 'question-circle' },
        ],
      },
    ];
  }

  // Section 9.1: Single Enterprise Workspace (Haile Resort & any newly created single enterprise)
  if (
    role === 'enterprise_head_office_admin' &&
    enterpriseId &&
    (enterpriseType === 'single_enterprise' || enterpriseId === 'ent-haile')
  ) {
    const cleanBrandLabel = scopeName
      ? scopeName.replace(/\s+(Group|PLC|LLC|Ltd\.?|Inc\.?|Corp\.?)$/i, '').trim() || scopeName
      : 'Primary Brand';
    return [
      {
        title: 'Workspace',
        items: [{ label: 'Dashboard', route: `/enterprise/${enterpriseId}/dashboard`, icon: 'home-2' }],
      },
      {
        title: 'Brand',
        items: [
          { label: cleanBrandLabel, route: `/enterprise/${enterpriseId}/brand-overview`, icon: 'star-circle' },
          { label: 'Brand Profile', route: `/enterprise/${enterpriseId}/brand-profile`, icon: 'pen-new-square' },
          { label: 'Design Builder', route: `/enterprise/${enterpriseId}/design-builder`, icon: 'pallete-2' },
        ],
      },
      {
        title: 'Locations',
        items: [
          { label: 'Branches', route: `/enterprise/${enterpriseId}/branches`, icon: 'city' },
          { label: 'Headquarters', route: `/enterprise/${enterpriseId}/headquarters`, icon: 'crown' },
        ],
      },
      {
        title: 'People',
        items: [
          { label: 'Administrators', route: `/enterprise/${enterpriseId}/administrators`, icon: 'users-group-rounded' },
        ],
      },
      {
        title: 'Operations',
        items: [
          { label: 'Services', route: `/enterprise/${enterpriseId}/services`, icon: 'case-round' },
          { label: 'Documents', route: `/enterprise/${enterpriseId}/documents`, icon: 'folder-with-files' },
        ],
      },
      {
        title: 'Reporting',
        items: [{ label: 'Reports', route: `/enterprise/${enterpriseId}/reports`, icon: 'chart-2' }],
      },
      {
        title: 'Governance',
        items: [{ label: 'Activity Log', route: `/enterprise/${enterpriseId}/activity`, icon: 'history' }],
      },
      {
        title: 'Account',
        items: [
          { label: 'Settings', route: '/account/profile', icon: 'settings' },
          { label: 'Help', route: '/account/help', icon: 'question-circle' },
        ],
      },
    ];
  }

  // Section 7.1: MIDROC Head Office Workspace (and other Holding Group Head Offices)
  if (role === 'enterprise_head_office_admin' && enterpriseId) {
    return [
      {
        title: 'Workspace',
        items: [{ label: 'Dashboard', route: `/enterprise/${enterpriseId}/dashboard`, icon: 'home-2' }],
      },
      {
        title: 'Organization',
        items: [
          { label: 'Brands', route: `/enterprise/${enterpriseId}/brands`, icon: 'layers' },
          { label: 'Owned Brands', route: `/enterprise/${enterpriseId}/listings`, icon: 'shop' },
          { label: 'Linked Businesses', route: `/enterprise/${enterpriseId}/linked-businesses`, icon: 'link-round' },
          { label: 'Design Builder', route: `/enterprise/${enterpriseId}/design-builder`, icon: 'pallete-2' },
        ],
      },
      {
        title: 'People',
        items: [
          { label: 'Administrators', route: `/enterprise/${enterpriseId}/administrators`, icon: 'users-group-rounded' },
        ],
      },
      {
        title: 'Operations',
        items: [
          { label: 'Documents', route: `/enterprise/${enterpriseId}/documents`, icon: 'folder-with-files' },
          { label: 'Reports', route: `/enterprise/${enterpriseId}/reports`, icon: 'chart-2' },
        ],
      },
      {
        title: 'Governance',
        items: [{ label: 'Activity Log', route: `/enterprise/${enterpriseId}/activity`, icon: 'history' }],
      },
      {
        title: 'Account',
        items: [
          { label: 'Settings', route: '/account/profile', icon: 'settings' },
          { label: 'Help', route: '/account/help', icon: 'question-circle' },
        ],
      },
    ];
  }

  // Section 8.1: Sheraton Brand Admin Workspace
  if (role === 'brand_admin' && brandId) {
    return [
      {
        title: 'Workspace',
        items: [{ label: 'Dashboard', route: `/brand/${brandId}/dashboard`, icon: 'home-2' }],
      },
      {
        title: 'Brand',
        items: [
          { label: 'Brand Profile', route: `/brand/${brandId}/profile`, icon: 'pen-new-square' },
          { label: 'Public Listing', route: `/brand/${brandId}/public-listing`, icon: 'global' },
          { label: 'Customer Design', route: `/brand/${brandId}/design`, icon: 'pallete-2' },
        ],
      },
      {
        title: 'Businesses',
        items: [
          { label: 'Owned Brands', route: `/brand/${brandId}/listings`, icon: 'shop-2' },
          { label: 'Linked Businesses', route: `/brand/${brandId}/linked-businesses`, icon: 'link-circle' },
        ],
      },
      {
        title: 'Management',
        items: [
          { label: 'Listing Managers', route: `/brand/${brandId}/administrators`, icon: 'user-id' },
        ],
      },
      {
        title: 'Reporting',
        items: [{ label: 'Reports', route: `/brand/${brandId}/reports`, icon: 'chart-2' }],
      },
      {
        title: 'Governance',
        items: [{ label: 'Activity Log', route: `/brand/${brandId}/activity`, icon: 'history' }],
      },
      {
        title: 'Account',
        items: [
          { label: 'Settings', route: '/account/profile', icon: 'settings' },
          { label: 'Help', route: '/account/help', icon: 'question-circle' },
        ],
      },
    ];
  }

  // Branch Manager Workspace
  if (role === 'branch_manager' && enterpriseId) {
    return [
      {
        title: 'Branch Operations',
        items: [
          ...(branchId
            ? [{ label: 'Active Branch Overview', route: `/enterprise/${enterpriseId}/branches/${branchId}`, icon: 'map-point' }]
            : []),
          { label: 'Branches', route: `/enterprise/${enterpriseId}/branches`, icon: 'city' },
          { label: 'Services', route: `/enterprise/${enterpriseId}/services`, icon: 'case-round' },
          { label: 'Reports', route: `/enterprise/${enterpriseId}/reports`, icon: 'chart-2' },
        ],
      },
      {
        title: 'Account',
        items: [
          { label: 'Activity Log', route: `/enterprise/${enterpriseId}/activity`, icon: 'history' },
          { label: 'Settings', route: '/account/profile', icon: 'settings' },
          { label: 'Help', route: '/account/help', icon: 'question-circle' },
        ],
      },
    ];
  }

  // Listing / Venue Manager Workspace
  const targetListing = listingId || 'list-stagioni';
  return [
    {
      title: 'Restaurant',
      items: [
        { label: 'Dashboard', route: `/listing/${targetListing}/dashboard`, icon: 'home-2' },
        { label: 'Restaurant Profile', route: `/listing/${targetListing}/profile`, icon: 'shop' },
        { label: 'Menu Management', route: `/listing/${targetListing}/menu`, icon: 'book-bookmark' },
        { label: 'Reservations', route: `/listing/${targetListing}/reservations`, icon: 'calendar-mark' },
        { label: 'Operating Hours', route: `/listing/${targetListing}/hours`, icon: 'clock-circle' },
      ],
    },
    {
      title: 'Insights',
      items: [{ label: 'Performance', route: `/listing/${targetListing}/performance`, icon: 'chart-2' }],
    },
    {
      title: 'Account',
      items: [
        { label: 'Activity Log', route: `/listing/${targetListing}/activity`, icon: 'history' },
        { label: 'Settings', route: '/account/profile', icon: 'settings' },
        { label: 'Help', route: '/account/help', icon: 'question-circle' },
      ],
    },
  ];
}

function computeBreadcrumbs(route: string, scopeName: string): string[] {
  const clean = route.split('?')[0];
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 0) return [scopeName];
  const last = parts[parts.length - 1]
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  if (parts[0] === 'platform') {
    if (parts[1] === 'enterprises' && parts[2] === 'new') {
      return ['Platform', 'Enterprises', 'Create Enterprise'];
    }
    if (parts[1] === 'enterprises' && parts[2] && !['holding-groups', 'single-enterprises'].includes(parts[2])) {
      return ['Platform', 'Enterprises', 'Enterprise Workspace'];
    }
    if (parts[1] === 'administrators' && parts[2] === 'new') {
      return ['Platform', 'Administrators', 'Invite Administrator'];
    }
    if (parts[1] === 'industries' && parts[2] === 'new') {
      return ['Platform', 'Industries', 'Add Industry'];
    }
    if (parts[1] === 'documents' && parts[2] === 'new') {
      return ['Platform', 'Documents', 'Upload Contract'];
    }
    if (parts[1] === 'attention') {
      return ['Platform', 'Operational Attention'];
    }
    return ['Platform', last];
  }
  if (parts[0] === 'account') {
    return ['Account', last];
  }
  if (parts[parts.length - 1] === 'new' && parts.length >= 4) {
    const parent = parts[parts.length - 2].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return [scopeName, parent, 'Create New'];
  }
  if (parts[0] === 'enterprise' && parts[2] === 'branches' && parts[3] && parts[3] !== 'new') {
    return [scopeName, 'Branches', 'Branch Details'];
  }
  if (parts[0] === 'enterprise' && parts[2] === 'design-builder') {
    return [scopeName, 'Brand Design Builder'];
  }
  if (parts[0] === 'brand' && parts[2] === 'public-listing') {
    return [scopeName, 'Public Listing', parts[3] === 'edit' ? 'Edit Listing' : 'Showcase'];
  }
  if (parts[0] === 'brand' && parts[2] === 'design') {
    return [scopeName, 'Customer-Facing Design'];
  }
  return [scopeName, last];
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    route,
    navigate,
    theme,
    setTheme,
    notifications,
    unreadCount,
    refreshNotifications,
    demoAccounts,
    switchDemoRole,
    switchActiveAssignment,
    dataVersion,
    resetDemoData,
    clearDemoData,
    workspaceDataMode,
    logout,
    setCommandOpen,
    setAuthViewMode,
    toasts,
    dismissToast,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [roleLauncherOpen, setRoleLauncherOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherQuery, setSwitcherQuery] = useState('');
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [workspaceOptions, setWorkspaceOptions] = useState<SwitchableWorkspaceOption[]>([]);
  const switcherRef = useRef<HTMLDivElement>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);

  // Lock background scroll whenever a drawer overlay is open
  useLockBodyScroll(mobileMenuOpen || roleLauncherOpen);

  const primary = user?.primaryAssignment;

  useEffect(() => {
    if (!user) {
      setWorkspaceOptions([]);
      return;
    }
    let cancelled = false;
    apiRequest<{ options: SwitchableWorkspaceOption[] }>('/auth/switchable-workspaces')
      .then((res) => {
        if (!cancelled) setWorkspaceOptions(res.options || []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id, primary?.id, dataVersion]);

  useEffect(() => {
    if (!switcherOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [switcherOpen]);

  const handleSwitchOperation = async (opt: SwitchableWorkspaceOption) => {
    setSwitchingId(opt.id);
    try {
      await switchActiveAssignment(
        opt.assignmentId
          ? { assignmentId: opt.assignmentId }
          : { scopeType: opt.scopeType, scopeId: opt.scopeId }
      );
      setSwitcherOpen(false);
      setSwitcherQuery('');
    } finally {
      setSwitchingId(null);
    }
  };

  const navGroups = useMemo(
    () =>
      buildNavForUser(
        primary?.role,
        primary?.enterpriseId,
        primary?.brandId,
        primary?.listingId,
        primary?.enterpriseType,
        primary?.scopeName,
        primary?.branchId
      ),
    [
      primary?.role,
      primary?.enterpriseId,
      primary?.brandId,
      primary?.listingId,
      primary?.enterpriseType,
      primary?.scopeName,
      primary?.branchId,
    ]
  );

  const breadcrumbs = computeBreadcrumbs(route, primary?.scopeName || 'Meridian');
  const currentPath = route.split('?')[0];

  const handleMarkAllRead = async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    await refreshNotifications();
  };

  const handleNotifClick = async (id: string, targetRoute: string | null) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'POST' });
    await refreshNotifications();
    setNotifOpen(false);
    if (targetRoute) navigate(targetRoute);
  };

  const cycleTheme = () => {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-surface border-r border-line">
      {/* Brand & Workspace Context Header */}
      <div className="h-[68px] px-4 flex items-center justify-between border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => {
            navigate(navGroups[0]?.items[0]?.route || '/platform/dashboard');
            if (isMobile) setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white shrink-0">
            <SolarIcon name={getRoleIcon(primary?.role)} active size={18} />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink truncate leading-tight">
                {primary?.scopeName || 'Meridian'}
              </div>
              <div className="text-[11px] text-muted truncate">
                {primary?.role === 'super_admin'
                  ? 'Platform Governance'
                  : primary?.role === 'listing_manager'
                  ? 'Independent Venue'
                  : primary?.role === 'brand_admin'
                  ? 'Brand Workspace'
                  : primary?.role === 'branch_manager'
                  ? 'Branch Operations'
                  : 'Head Office'}
              </div>
            </div>
          )}
        </button>

        {!isMobile && (
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((v) => !v)}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-elevated transition-colors cursor-pointer"
          >
            <SolarIcon name={collapsed ? 'sidebar-minimalistic' : 'siderbar'} size={17} />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.title}>
            {(!collapsed || isMobile) && (
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-muted tracking-wide">
                {group.title}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  currentPath === item.route ||
                  (item.route !== '/platform/dashboard' &&
                    item.route.length > 10 &&
                    currentPath.startsWith(item.route + '/'));
                return (
                  <li key={item.route}>
                    <button
                      type="button"
                      title={collapsed && !isMobile ? item.label : undefined}
                      onClick={() => {
                        navigate(item.route);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 h-10 rounded-xl text-sm transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-accent/10 text-accent font-semibold'
                          : 'text-muted hover:text-ink hover:bg-elevated font-medium'
                      }`}
                    >
                      <SolarIcon name={item.icon} active={isActive} size={18} />
                      {(!collapsed || isMobile) && (
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Demo Role Launcher Anchor (Explicitly marked Demo Environment) */}
      <div className="p-3 border-t border-line shrink-0">
        <button
          type="button"
          onClick={() => {
            setRoleLauncherOpen((v) => !v);
            if (isMobile) setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-elevated border border-line hover:border-accent/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <SolarIcon name="user-hand-up" active size={17} className="text-accent" />
            {(!collapsed || isMobile) && (
              <div className="text-left min-w-0">
                <div className="text-xs font-semibold text-ink truncate">Switch Demo Role</div>
                <div className="text-[11px] text-muted truncate">Demo Environment</div>
              </div>
            )}
          </div>
          {(!collapsed || isMobile) && (
            <SolarIcon name="alt-arrow-right" size={14} className="text-muted shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-[95] flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/45"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-[264px] max-w-[84vw] h-full"
            >
              {renderSidebarContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[248px]'
        }`}
      >
        {/* Top Application Bar (68px height) */}
        <header className="sticky top-0 z-40 h-[68px] bg-surface border-b border-line px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl text-ink hover:bg-elevated cursor-pointer"
            >
              <SolarIcon name="hamburger-menu" size={20} />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb + idx}>
                  {idx > 0 && <span className="text-muted">/</span>}
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-ink truncate'
                        : 'text-muted hidden sm:inline truncate'
                    }
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Global Search & Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Brands / Businesses / Branches Operation Switcher Dropdown */}
            {workspaceOptions.length > 0 && (
              <div ref={switcherRef} className="relative">
                <button
                  type="button"
                  aria-label="Switch brand, branch, or business operation"
                  onClick={() => {
                    setSwitcherOpen((v) => !v);
                    setNotifOpen(false);
                    setProfileMenuOpen(false);
                  }}
                  className="flex items-center gap-2 h-10 px-2.5 sm:px-3 rounded-xl border border-line bg-elevated hover:border-accent/60 text-xs transition-colors cursor-pointer max-w-[230px]"
                >
                  <SolarIcon name={getRoleIcon(primary?.role)} active size={15} className="text-accent shrink-0" />
                  <span className="truncate font-medium text-ink">
                    {primary?.scopeName || 'Select Brand / Branch'}
                  </span>
                  {workspaceOptions.filter((o) => o.category === 'assigned').length > 1 && (
                    <span className="hidden xl:inline-flex px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[10px] font-semibold tabular-nums shrink-0">
                      {workspaceOptions.filter((o) => o.category === 'assigned').length}
                    </span>
                  )}
                  <SolarIcon name="alt-arrow-down" size={13} className="text-muted shrink-0" />
                </button>

                <AnimatePresence>
                  {switcherOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.14 }}
                      className="absolute right-0 top-12 z-50 w-80 sm:w-96 bg-surface border border-line rounded-2xl shadow-xl overflow-hidden"
                    >
                      <div className="p-3 border-b border-line space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-ink">Switch Brand / Business Operation</span>
                          <span className="text-[11px] text-muted tabular-nums">{workspaceOptions.length} scopes</span>
                        </div>
                        {workspaceOptions.length > 4 && (
                          <div className="relative">
                            <SolarIcon name="magnifer" size={14} className="text-muted absolute left-2.5 top-2.5" />
                            <input
                              type="text"
                              value={switcherQuery}
                              onChange={(e) => setSwitcherQuery(e.target.value)}
                              placeholder="Filter brands, branches, businesses..."
                              className="w-full h-8 pl-8 pr-3 rounded-lg bg-elevated border border-line text-xs text-ink focus:outline-none focus:border-accent"
                            />
                          </div>
                        )}
                      </div>

                      <div className="max-h-96 overflow-y-auto p-2 space-y-3">
                        {(['assigned', 'brand', 'branch', 'listing'] as const).map((cat) => {
                          const q = switcherQuery.trim().toLowerCase();
                          const groupItems = workspaceOptions.filter(
                            (o) =>
                              o.category === cat &&
                              (!q ||
                                o.label.toLowerCase().includes(q) ||
                                o.sublabel.toLowerCase().includes(q))
                          );
                          if (groupItems.length === 0) return null;
                          const groupLabel =
                            cat === 'assigned'
                              ? 'Your Assigned Operations'
                              : cat === 'brand'
                              ? 'Brands'
                              : cat === 'branch'
                              ? 'Branches'
                              : 'Businesses & Venues';
                          return (
                            <div key={cat}>
                              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                                {groupLabel}
                              </div>
                              <div className="space-y-0.5">
                                {groupItems.map((opt) => {
                                  const isCurrent =
                                    Boolean(opt.isActive) ||
                                    currentPath === opt.route ||
                                    currentPath.startsWith(opt.route + '/');
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      disabled={switchingId === opt.id}
                                      onClick={() => handleSwitchOperation(opt)}
                                      className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                                        isCurrent
                                          ? 'bg-accent/10 text-ink'
                                          : 'hover:bg-elevated text-ink'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                            isCurrent ? 'bg-accent text-white' : 'bg-elevated text-accent border border-line'
                                          }`}
                                        >
                                          <SolarIcon name={getRoleIcon(opt.role)} active={isCurrent} size={14} />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-ink truncate">{opt.label}</div>
                                          <div className="text-[11px] text-muted truncate">{opt.sublabel}</div>
                                        </div>
                                      </div>
                                      {opt.isActive && (
                                        <SolarIcon name="check-circle" active size={16} className="text-accent shrink-0" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex items-center gap-2.5 h-10 px-3 sm:px-3.5 rounded-xl bg-elevated border border-line text-xs text-muted hover:text-ink hover:border-muted/50 transition-colors cursor-pointer"
            >
              <SolarIcon name="magnifer" size={16} />
              <span className="hidden md:inline whitespace-nowrap">Search workspace...</span>
              <kbd className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface border border-line text-muted">
                ⌘K
              </kbd>
            </button>

            {/* Appearance Selector */}
            <button
              type="button"
              aria-label={`Appearance mode: ${theme}. Click to cycle Light, Dark, System.`}
              title={`Theme: ${theme}`}
              onClick={cycleTheme}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-line bg-surface hover:bg-elevated text-muted hover:text-ink transition-colors cursor-pointer"
            >
              <SolarIcon
                name={theme === 'dark' ? 'moon' : theme === 'light' ? 'sun-2' : 'monitor'}
                size={18}
              />
            </button>

            {/* Notification Center */}
            <div className="relative">
              <button
                type="button"
                aria-label="Open notifications"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                className="relative inline-flex items-center justify-center w-10 h-10 rounded-xl border border-line bg-surface hover:bg-elevated text-muted hover:text-ink transition-colors cursor-pointer"
              >
                <SolarIcon name="bell" active={notifOpen} size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-12 z-40 w-80 sm:w-96 bg-surface border border-line rounded-2xl shadow-xl overflow-hidden"
                  >
                    <div className="px-4 py-3.5 border-b border-line flex items-center justify-between">
                      <span className="text-sm font-semibold text-ink">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-xs font-medium text-accent hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-line">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-muted">
                          No notifications for this workspace.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotifClick(n.id, n.targetRoute)}
                            className={`w-full text-left p-4 hover:bg-elevated transition-colors cursor-pointer ${
                              !n.read ? 'bg-accent/[0.03]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted mb-1">
                              <span className="capitalize font-medium text-ink">{n.category}</span>
                              <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                            </div>
                            <div className="text-xs font-semibold text-ink">{n.title}</div>
                            <p className="text-xs text-muted mt-0.5 leading-relaxed">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* User Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 h-10 pl-2 pr-2.5 rounded-xl border border-line bg-surface hover:bg-elevated transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-elevated border border-line flex items-center justify-center text-xs font-semibold text-ink">
                  {user?.fullName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <span className="hidden md:inline text-xs font-medium text-ink max-w-[120px] truncate">
                  {user?.fullName}
                </span>
                <SolarIcon name="alt-arrow-down" size={14} className="text-muted" />
              </button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-12 z-40 w-64 bg-surface border border-line rounded-2xl shadow-xl py-2 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-line space-y-1">
                      <div className="text-sm font-semibold text-ink truncate">{user?.fullName}</div>
                      <div className="text-xs text-muted truncate">{user?.email}</div>
                      {primary?.role && (
                        <div className="pt-1">
                          <RoleIconLabel role={primary.role} size={14} />
                        </div>
                      )}
                      <div className="text-[11px] text-muted font-medium truncate">
                        {primary?.scopeName}
                      </div>
                    </div>
                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          navigate('/account/profile');
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                      >
                        <SolarIcon name="settings" size={15} />
                        Profile & Security Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setRoleLauncherOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                      >
                        <SolarIcon name="user-hand-up" size={15} />
                        Switch Demo Role
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setAuthViewMode('onboarding');
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                      >
                        <SolarIcon name="key-minimalistic" size={15} />
                        Test First-Login Onboarding
                      </button>
                    </div>
                    <div className="border-t border-line pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        <SolarIcon name="logout-2" size={15} />
                        Sign out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page Container (max-w 1600px, responsive padding) */}
        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-5 lg:px-8 py-6 lg:py-8">
          <motion.div
            key={`${user?.id}-${currentPath}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Demo Role Launcher Drawer Modal */}
      <AnimatePresence>
        {roleLauncherOpen && (
          <div className="fixed inset-0 z-[95] flex items-center justify-end" role="dialog" aria-modal="true" aria-label="Demo Role Switcher">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/45"
              onClick={() => setRoleLauncherOpen(false)}
            />
            <motion.div
              initial={{ x: 380 }}
              animate={{ x: 0 }}
              exit={{ x: 380 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-md h-full bg-surface border-l border-line flex flex-col"
            >
              <div className="p-6 border-b border-line flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-muted">Demo Environment Switcher</p>
                  <h2 className="font-editorial text-2xl text-ink mt-0.5">Switch Authenticated Role</h2>
                  <p className="text-xs text-muted mt-1 leading-relaxed">
                    Switching authenticates a real scoped session on the backend, re-evaluates permissions, clears cached views, and navigates to that role’s workspace.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close role switcher"
                  onClick={() => setRoleLauncherOpen(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-muted hover:text-ink hover:bg-elevated cursor-pointer"
                >
                  <SolarIcon name="close-circle" size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {workspaceDataMode === 'clean' && (
                  <div className="p-3.5 rounded-xl bg-accent/[0.06] border border-accent/25 text-xs text-ink leading-relaxed">
                    <div className="font-semibold text-accent mb-0.5">Clean Empty Workspace Active (0 Demo Data)</div>
                    <p className="text-muted">
                      You are starting from a blank slate as Super Admin. Create your own enterprises, brands, and administrators, or click <strong>Load full demo data</strong> below anytime to explore all sample roles.
                    </p>
                  </div>
                )}
                {demoAccounts.some((a) => a.isCustom) && (
                  <div className="space-y-2.5 pb-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                      Your Created Accounts
                    </div>
                    {demoAccounts
                      .filter((a) => a.isCustom)
                      .map((acc) => {
                        const isCurrent = user?.email === acc.email;
                        const roleKey = inferRoleFromLabel(acc.roleLabel);
                        return (
                          <button
                            key={acc.email}
                            type="button"
                            onClick={async () => {
                              setRoleLauncherOpen(false);
                              await switchDemoRole(acc.email);
                            }}
                            className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                              isCurrent
                                ? 'border-accent bg-accent/[0.06]'
                                : 'border-accent/30 bg-elevated hover:border-accent'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                    isCurrent
                                      ? 'bg-accent text-white border-accent'
                                      : 'bg-surface text-accent border-line'
                                  }`}
                                >
                                  <SolarIcon name={getRoleIcon(roleKey)} active size={18} />
                                </div>
                                <div className="min-w-0">
                                  <span className="text-sm font-semibold text-ink block truncate">{acc.roleLabel}</span>
                                  <div className="text-xs font-medium text-muted truncate">
                                    {acc.fullName} · {acc.scopeLabel}
                                  </div>
                                </div>
                              </div>
                              {isCurrent ? (
                                <span className="text-xs font-medium text-accent shrink-0">Active</span>
                              ) : (
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-accent/10 text-accent shrink-0">
                                  Created
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted mt-2 leading-relaxed">{acc.description}</p>
                            <div className="text-[11px] font-mono text-muted mt-1.5">{acc.email}</div>
                          </button>
                        );
                      })}
                  </div>
                )}

                {demoAccounts.some((a) => !a.isCustom) && (
                  <div className="space-y-2.5">
                    {demoAccounts.some((a) => a.isCustom) && (
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted pt-1">
                        Built-in Identities
                      </div>
                    )}
                    {demoAccounts
                      .filter((a) => !a.isCustom)
                      .map((acc) => {
                        const isCurrent = user?.email === acc.email;
                        const roleKey = inferRoleFromLabel(acc.roleLabel);
                        return (
                          <button
                            key={acc.email}
                            type="button"
                            onClick={async () => {
                              setRoleLauncherOpen(false);
                              await switchDemoRole(acc.email);
                            }}
                            className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                              isCurrent
                                ? 'border-accent bg-accent/[0.06]'
                                : 'border-line bg-elevated hover:border-muted/60'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                    isCurrent
                                      ? 'bg-accent text-white border-accent'
                                      : 'bg-surface text-accent border-line'
                                  }`}
                                >
                                  <SolarIcon name={getRoleIcon(roleKey)} active size={18} />
                                </div>
                                <div className="min-w-0">
                                  <span className="text-sm font-semibold text-ink block truncate">{acc.roleLabel}</span>
                                  <div className="text-xs font-medium text-muted truncate">
                                    {acc.fullName} · {acc.scopeLabel}
                                  </div>
                                </div>
                              </div>
                              {isCurrent && (
                                <span className="text-xs font-medium text-accent shrink-0">Active</span>
                              )}
                            </div>
                            <p className="text-xs text-muted mt-2.5 leading-relaxed">{acc.description}</p>
                            <div className="text-[11px] font-mono text-muted mt-2">{acc.email}</div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="p-5 border-t border-line bg-elevated space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Workspace Data Mode
                </div>
                <button
                  type="button"
                  disabled={clearingDemo || resettingDemo}
                  onClick={async () => {
                    setClearingDemo(true);
                    try {
                      await clearDemoData();
                      setRoleLauncherOpen(false);
                    } finally {
                      setClearingDemo(false);
                    }
                  }}
                  className="w-full h-10 rounded-xl border border-danger/35 bg-danger/5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SolarIcon name="trash-bin-trash" size={16} />
                  {clearingDemo ? 'Clearing demo data...' : 'Clear all demo data (Empty state)'}
                </button>
                <button
                  type="button"
                  disabled={resettingDemo || clearingDemo}
                  onClick={async () => {
                    setResettingDemo(true);
                    try {
                      await resetDemoData();
                      setRoleLauncherOpen(false);
                    } finally {
                      setResettingDemo(false);
                    }
                  }}
                  className="w-full h-10 rounded-xl border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent/15 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SolarIcon name="restart" size={16} />
                  {resettingDemo ? 'Loading full demo data...' : 'Load full demo data'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleLauncherOpen(false);
                    setAuthViewMode('onboarding');
                  }}
                  className="w-full h-10 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-canvas transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SolarIcon name="key-minimalistic" size={16} />
                  Open First-Login Temporary Credential Flow
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Command Palette & Role Tutorial */}
      <CommandPalette />
      <RoleTutorialModal />

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[130] flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="pointer-events-auto p-3.5 rounded-xl bg-surface border border-line shadow-lg flex items-start gap-2.5"
            >
              <SolarIcon
                name={
                  t.tone === 'success'
                    ? 'check-circle'
                    : t.tone === 'error'
                    ? 'danger-circle'
                    : 'info-circle'
                }
                active
                size={18}
                className={
                  t.tone === 'success'
                    ? 'text-success mt-0.5'
                    : t.tone === 'error'
                    ? 'text-danger mt-0.5'
                    : 'text-info mt-0.5'
                }
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-ink">{t.title}</div>
                {t.description && <p className="text-xs text-muted mt-0.5">{t.description}</p>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="text-muted hover:text-ink cursor-pointer"
              >
                <SolarIcon name="close-circle" size={16} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
