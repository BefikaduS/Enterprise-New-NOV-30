import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest } from '../../services/api';
import { SolarIcon } from '../ui/SolarIcon';
import { useLockBodyScroll } from '../ui/Primitives';

interface SearchResult {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  route: string;
}

export const CommandPalette: React.FC = () => {
  const { commandOpen, setCommandOpen, navigate, user } = useApp();
  useLockBodyScroll(commandOpen);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const primary = user?.primaryAssignment;
  const quickLinks: SearchResult[] = React.useMemo(() => {
    if (!primary) return [];
    if (primary.role === 'super_admin') {
      return [
        { type: 'Destination', id: 'nav-1', title: 'Platform Dashboard', subtitle: 'Overview & attention queue', route: '/platform/dashboard' },
        { type: 'Destination', id: 'nav-att', title: 'Operational Attention', subtitle: 'All operations needing attention', route: '/platform/attention' },
        { type: 'Destination', id: 'nav-2', title: 'Enterprise Directory', subtitle: 'Holding Groups & Single Enterprises', route: '/platform/enterprises' },
        { type: 'Destination', id: 'nav-3', title: 'Industries Directory', subtitle: '11 classifications & filtered tables', route: '/platform/industries' },
        { type: 'Destination', id: 'nav-4', title: 'Subscriptions & Billing', subtitle: 'Plans, capacity & renewals', route: '/platform/subscriptions' },
        { type: 'Destination', id: 'nav-6', title: 'Brand Designs', subtitle: 'Review & approve Head Office brand designs', route: '/platform/brand-designs' },
        { type: 'Destination', id: 'nav-5', title: 'Global Audit Logs', subtitle: 'Immutable security & governance trail', route: '/platform/audit-logs' },
      ];
    }
    if (
      primary.role === 'enterprise_head_office_admin' &&
      primary.enterpriseId &&
      (primary.enterpriseType === 'single_enterprise' || primary.enterpriseId === 'ent-haile')
    ) {
      const label = primary.scopeName || 'Enterprise';
      return [
        { type: 'Destination', id: 'nav-h1', title: `${label} Dashboard`, subtitle: 'Locations & operational overview', route: `/enterprise/${primary.enterpriseId}/dashboard` },
        { type: 'Destination', id: 'nav-h2', title: 'Branches & Headquarters', subtitle: 'Manage headquarters and regional branches', route: `/enterprise/${primary.enterpriseId}/branches` },
        { type: 'Destination', id: 'nav-h3', title: 'Administrators', subtitle: 'Branch managers & pending invitations', route: `/enterprise/${primary.enterpriseId}/administrators` },
        { type: 'Destination', id: 'nav-h4', title: 'Documents', subtitle: 'Contracts, operating licenses & audits', route: `/enterprise/${primary.enterpriseId}/documents` },
      ];
    }
    if (primary.role === 'branch_manager' && primary.enterpriseId) {
      return [
        { type: 'Destination', id: 'nav-br1', title: 'Branch Dashboard', subtitle: 'Locations & operational overview', route: `/enterprise/${primary.enterpriseId}/dashboard` },
        { type: 'Destination', id: 'nav-br2', title: 'Branches', subtitle: 'Inspect branch details & headquarters', route: `/enterprise/${primary.enterpriseId}/branches` },
        { type: 'Destination', id: 'nav-br3', title: 'Services', subtitle: 'Configured operational service modules', route: `/enterprise/${primary.enterpriseId}/services` },
        { type: 'Destination', id: 'nav-br4', title: 'Reports', subtitle: 'Branch performance & occupancy metrics', route: `/enterprise/${primary.enterpriseId}/reports` },
      ];
    }
    if (primary.role === 'enterprise_head_office_admin' && primary.enterpriseId) {
      return [
        { type: 'Destination', id: 'nav-m1', title: 'Head Office Dashboard', subtitle: 'Brands & pending reviews', route: `/enterprise/${primary.enterpriseId}/dashboard` },
        { type: 'Destination', id: 'nav-m2', title: 'Primary Brands', subtitle: 'Manage enterprise primary brands', route: `/enterprise/${primary.enterpriseId}/brands` },
        { type: 'Destination', id: 'nav-m3', title: 'Linked Businesses', subtitle: 'Review independent partner linking requests', route: `/enterprise/${primary.enterpriseId}/linked-businesses` },
        { type: 'Destination', id: 'nav-m5', title: 'Brand Design Builder', subtitle: 'Drag-and-drop customer-facing design studio', route: `/enterprise/${primary.enterpriseId}/design-builder` },
        { type: 'Destination', id: 'nav-m4', title: 'Administrators', subtitle: 'Scoped brand & enterprise invitations', route: `/enterprise/${primary.enterpriseId}/administrators` },
      ];
    }
    if (primary.role === 'brand_admin' && primary.brandId) {
      return [
        { type: 'Destination', id: 'nav-b1', title: 'Brand Dashboard', subtitle: 'Owned & linked portfolio', route: `/brand/${primary.brandId}/dashboard` },
        { type: 'Destination', id: 'nav-b2', title: 'Owned Brands', subtitle: 'Manage brand-owned venues & properties', route: `/brand/${primary.brandId}/listings` },
        { type: 'Destination', id: 'nav-b3', title: 'Linked Businesses', subtitle: 'Partner relationships & linking requests', route: `/brand/${primary.brandId}/linked-businesses` },
      ];
    }
    if (primary.role === 'listing_manager' && primary.listingId) {
      return [
        { type: 'Destination', id: 'nav-l1', title: 'Venue Dashboard', subtitle: 'Daily reservations & service overview', route: `/listing/${primary.listingId}/dashboard` },
        { type: 'Destination', id: 'nav-l2', title: 'Menu Management', subtitle: 'Menus, categories, prices & availability', route: `/listing/${primary.listingId}/menu` },
        { type: 'Destination', id: 'nav-l3', title: 'Reservations', subtitle: 'Table assignments & guest bookings', route: `/listing/${primary.listingId}/reservations` },
        { type: 'Destination', id: 'nav-l4', title: 'Operating Hours', subtitle: 'Weekly lunch & dinner service blocks', route: `/listing/${primary.listingId}/hours` },
      ];
    }
    return [];
  }, [primary]);

  useEffect(() => {
    if (!commandOpen) {
      setQuery('');
      setResults([]);
      setSelectedIdx(0);
      return;
    }
    if (!query.trim()) {
      setResults(quickLinks);
      setSelectedIdx(0);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest<{ results: SearchResult[] }>(
          `/search?q=${encodeURIComponent(query.trim())}`
        );
        const filteredNav = quickLinks.filter(
          (l) =>
            l.title.toLowerCase().includes(query.toLowerCase()) ||
            l.subtitle.toLowerCase().includes(query.toLowerCase())
        );
        setResults([...res.results, ...filteredNav]);
        setSelectedIdx(0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query, commandOpen, quickLinks]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setCommandOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((prev) => (results.length ? (prev - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter' && results[selectedIdx]) {
      e.preventDefault();
      navigate(results[selectedIdx].route);
      setCommandOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {commandOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-start justify-center pt-[12vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global scoped search"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/45"
            onClick={() => setCommandOpen(false)}
          />
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 w-full max-w-xl bg-surface border border-line rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
              <SolarIcon name="magnifer" size={18} className="text-muted" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search authorized enterprises, brands, listings, branches, documents..."
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted outline-none"
              />
              <kbd className="text-[11px] font-mono text-muted border border-line rounded px-1.5 py-0.5">
                ESC
              </kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {loading ? (
                <div className="p-4 text-xs text-muted">Searching authorized scope...</div>
              ) : results.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted">
                  No authorized records match "{query}".
                </div>
              ) : (
                <ul role="listbox">
                  {results.map((item, idx) => (
                    <li key={`${item.type}-${item.id}`}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(item.route);
                          setCommandOpen(false);
                        }}
                        onMouseEnter={() => setSelectedIdx(idx)}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                          idx === selectedIdx ? 'bg-elevated text-ink' : 'text-ink hover:bg-elevated/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{item.title}</div>
                          <div className="text-xs text-muted truncate">{item.subtitle}</div>
                        </div>
                        <span className="text-[11px] font-medium text-muted shrink-0">
                          {item.type}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-4 py-2.5 border-t border-line bg-elevated flex items-center justify-between text-[11px] text-muted">
              <span>Results strictly filtered to your active permission scope</span>
              <span>↑↓ Navigate · ↵ Open</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
