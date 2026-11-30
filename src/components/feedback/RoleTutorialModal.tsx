import React, { useEffect, useState } from 'react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest } from '../../services/api';
import { Modal } from '../ui/Primitives';
import { SolarIcon } from '../ui/SolarIcon';

interface Slide {
  icon: string;
  title: string;
  body: string;
  tip: string;
}

function getSlidesForRole(
  role?: string,
  entId?: string | null,
  enterpriseType?: string | null,
  scopeName?: string | null
): Slide[] {
  if (role === 'super_admin') {
    return [
      {
        icon: 'shield-keyhole',
        title: 'Welcome to platform management',
        body: 'You govern the entire Meridian ecosystem across Holding Groups and Single Enterprises with explicit capacity ceilings and tamper-resistant audit records.',
        tip: 'Sensitive data access is always scoped, authorized, and recorded in Audit Logs.',
      },
      {
        icon: 'buildings-2',
        title: 'Create and organize enterprises',
        body: 'Provision Holding Groups for multi-brand conglomerates like MIDROC or Single Enterprises like Haile Resort, separately classified across 11 global industries.',
        tip: 'Enterprise structure and industry classification remain independent dimensions.',
      },
      {
        icon: 'layers-minimalistic',
        title: 'Manage brands and subscriptions',
        body: 'Initialize Draft primary brands during enterprise onboarding and enforce both configured capacity limits and subscription entitlements.',
        tip: 'When an enterprise reaches capacity, new creations pause without disrupting live operations.',
      },
      {
        icon: 'users-group-two-rounded',
        title: 'Assign administrators and permissions',
        body: 'Invite Enterprise Head Office Admins, Brand Admins, and Listing Managers with one-time hashed temporary credentials shown only once upon creation.',
        tip: 'Revoking an assignment removes only that scope while keeping multi-scope accounts intact.',
      },
      {
        icon: 'document-text',
        title: 'Monitor audit logs and platform activity',
        body: 'Inspect every enterprise creation, suspension, role change, linking approval, and denied access attempt with correlation IDs and CSV exports.',
        tip: 'Press Cmd/Ctrl + K anytime to jump across authorized records.',
      },
    ];
  }

  if (
    (role === 'enterprise_head_office_admin' && (enterpriseType === 'single_enterprise' || entId === 'ent-haile')) ||
    role === 'branch_manager'
  ) {
    const label = scopeName || 'your enterprise';
    return [
      {
        icon: 'map-point-wave',
        title: `Welcome to ${label}`,
        body: `Your Head Office workspace centers on ${label}'s primary brand and its physical locations.`,
        tip: 'Branches belong strictly to the primary brand while Head Office oversees consolidated operations.',
      },
      {
        icon: 'star-circle',
        title: 'Manage your primary brand',
        body: `Keep ${label}'s brand identity, contact details, service modules, and enterprise compliance documents current.`,
        tip: 'All updates are recorded in your scoped Enterprise Activity Log.',
      },
      {
        icon: 'city',
        title: 'Create branches within capacity',
        body: 'Add new locations with address validation, duplicate checks, assigned branch managers, and operational service configurations.',
        tip: 'Your active plan enforces branch capacity automatically on the server.',
      },
      {
        icon: 'crown',
        title: 'Designate and transfer headquarters',
        body: 'Exactly one active branch can hold Headquarters status at any time. Transferring headquarters automatically converts the previous HQ into a standard branch.',
        tip: 'Suspended or inactive branches cannot silently become Headquarters.',
      },
      {
        icon: 'chart-2',
        title: 'Manage your locations and reports',
        body: 'Track occupancy, room inventory, and monthly performance across your branches, and export CSV reports on demand.',
        tip: 'You can replay this guide anytime from Help in the sidebar.',
      },
    ];
  }

  if (role === 'enterprise_head_office_admin') {
    const label = scopeName || 'Head Office';
    return [
      {
        icon: 'buildings',
        title: `Welcome to ${label}`,
        body: 'Coordinate your holding group primary brands, authorized venues, independent partner links, and enterprise documents from one scoped workspace.',
        tip: 'Other enterprises remain completely isolated from your workspace.',
      },
      {
        icon: 'layers',
        title: 'Complete your primary brands',
        body: 'Review Sheraton and MOHA brand readiness, assign Brand Administrators, and transition Draft brands to Active status when setup completes.',
        tip: 'Use the three-dot menu on any brand row for profile updates or activation.',
      },
      {
        icon: 'shop',
        title: 'Manage owned listings',
        body: 'Create and oversee brand-owned venues such as Aqua Spa and Club with category-specific operational modules.',
        tip: 'Owned listings are visually separated from independently owned linked partners.',
      },
      {
        icon: 'link-round',
        title: 'Review linked business requests',
        body: 'Approve or decline requests from independent operators seeking to connect with Sheraton or MOHA without ever transferring their business ownership.',
        tip: 'Declining a request always requires a documented reason for the audit trail.',
      },
      {
        icon: 'chart-square',
        title: 'Manage administrators and reports',
        body: 'Invite scoped brand administrators, inspect subscription capacity usage, and export authorized MIDROC governance reports.',
        tip: 'All MIDROC actions appear chronologically in your Activity Log.',
      },
    ];
  }

  if (role === 'brand_admin') {
    return [
      {
        icon: 'crown-star',
        title: 'Welcome to Sheraton',
        body: 'Your Brand Admin workspace is dedicated exclusively to Sheraton, its owned venues, and approved partner businesses.',
        tip: 'Sibling brands like MOHA and other enterprises remain strictly isolated.',
      },
      {
        icon: 'pen-new-square',
        title: 'Manage your brand profile',
        body: 'Maintain Sheraton imagery, hospitality classification, brand description, and public contact information.',
        tip: 'Brand profile changes reflect immediately across your owned listings.',
      },
      {
        icon: 'shop-2',
        title: 'Create owned listings',
        body: 'Launch and manage Sheraton-owned venues including Aqua Spa and Club with tailored spa, event, and leisure modules.',
        tip: 'You can suspend or edit owned listings using each row’s three-dot action menu.',
      },
      {
        icon: 'link-circle',
        title: 'Manage linked businesses',
        body: 'Review Stagioni’s approved partnership and evaluate incoming linking requests while respecting independent business ownership.',
        tip: 'Brand Admins can review permitted data or unlink a partner, but never alter independent ownership.',
      },
      {
        icon: 'user-id',
        title: 'Assign Listing Managers',
        body: 'Invite operational Listing Managers scoped strictly to individual venues like Aqua Spa or Club.',
        tip: 'Replay this walkthrough anytime from Account → Help.',
      },
    ];
  }

  return [
    {
      icon: 'plate',
      title: 'Welcome to Stagioni',
      body: 'This operational workspace is tailored for daily restaurant management. Stagioni remains independently owned while linked to Sheraton.',
      tip: 'Enterprise and Sheraton administrative records stay cleanly separated from your restaurant tools.',
    },
    {
      icon: 'shop',
      title: 'Manage your restaurant profile',
      body: 'Keep Stagioni’s dining room profile, contact phone, location directions, and weekly operating hours accurate.',
      tip: 'Your approved Sheraton link surfaces only the public dining details you authorized.',
    },
    {
      icon: 'book-bookmark',
      title: 'Build and publish your menus',
      body: 'Organize Main, Lunch, and Seasonal menus across categories, adjust ETB pricing, mark sold-out dishes unavailable, and add dietary notes.',
      tip: 'Deleting a menu always prompts for confirmation before affecting published content.',
    },
    {
      icon: 'calendar-mark',
      title: 'Manage guest reservations',
      body: 'Track today’s seating schedule, confirm pending bookings, reassign tables, and handle cancellations with clear guest notes.',
      tip: 'Status updates automatically log to Stagioni’s Activity Log.',
    },
    {
      icon: 'history',
      title: 'Review restaurant activity',
      body: 'Audit menu edits, availability toggles, and booking actions in one chronological restaurant log.',
      tip: 'Use Cmd/Ctrl + K to jump directly to Menu Management or Reservations.',
    },
  ];
}

export const RoleTutorialModal: React.FC = () => {
  const { tutorialOpen, setTutorialOpen, user, refreshUser, pushToast } = useApp();
  const [step, setStep] = useState(0);
  const slides = getSlidesForRole(
    user?.primaryAssignment?.role,
    user?.primaryAssignment?.enterpriseId,
    user?.primaryAssignment?.enterpriseType,
    user?.primaryAssignment?.scopeName
  );

  useEffect(() => {
    if (tutorialOpen) setStep(0);
  }, [tutorialOpen, user?.id]);

  const persistProgress = async (completed: boolean, currentStep: number) => {
    try {
      await apiRequest('/account/tutorial', {
        method: 'POST',
        body: { completed, currentStep },
      });
      await refreshUser();
    } catch {
      // ignore
    }
  };

  const handleFinish = async () => {
    await persistProgress(true, slides.length - 1);
    setTutorialOpen(false);
    pushToast('success', 'Workspace guide completed', 'You can replay this guide anytime from Help.');
  };

  const handleSkip = async () => {
    await persistProgress(true, step);
    setTutorialOpen(false);
  };

  const current = slides[step] || slides[0];

  return (
    <Modal
      open={tutorialOpen}
      onClose={handleSkip}
      title={current.title}
      description={`Step ${step + 1} of ${slides.length} · Tailored for ${user?.primaryAssignment?.scopeName || 'your workspace'}`}
      size="md"
      footer={
        <div className="w-full flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleSkip}
            className="text-xs font-medium text-muted hover:text-ink px-2 py-2 cursor-pointer"
          >
            Skip guide
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
              >
                Previous
              </button>
            )}
            {step < slides.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-accent text-white hover:bg-accent-hover cursor-pointer"
              >
                Next step
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-accent text-white hover:bg-accent-hover cursor-pointer"
              >
                Finish walkthrough
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-1.5" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={slides.length}>
          {slides.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                i <= step ? 'bg-accent' : 'bg-line'
              }`}
            />
          ))}
        </div>

        <div className="flex items-start gap-4 p-5 rounded-xl bg-elevated border border-line">
          <div className="w-11 h-11 rounded-xl bg-surface border border-line flex items-center justify-center text-accent shrink-0">
            <SolarIcon name={current.icon} active size={22} />
          </div>
          <div className="space-y-2">
            <p className="text-sm text-ink leading-relaxed">{current.body}</p>
            <p className="text-xs text-muted leading-relaxed">{current.tip}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
