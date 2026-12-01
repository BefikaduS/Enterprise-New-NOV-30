import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest } from '../../services/api';
import {
  ActionMenu,
  EditorialCover,
  EmptyState,
  ErrorBanner,
  formatCurrency,
  formatDateTime,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import type { Listing, Menu, MenuCategory, MenuItem, OperatingHour, Reservation } from '../../types/domain';

interface ListingPayload {
  listing: Listing;
  relationships: Array<{
    id: string;
    targetBrandName: string;
    targetEnterpriseName: string;
    relationshipType: string;
    approvedPermissions: string[];
    status: string;
  }>;
  menus: Menu[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  reservations: Reservation[];
  operatingHours: OperatingHour[];
  activities: any[];
  canEdit: boolean;
}

export const StagioniWorkspaceFeature: React.FC<{
  listingId: string;
  section: 'dashboard' | 'profile' | 'menu' | 'reservations' | 'hours' | 'performance';
}> = ({ listingId, section }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion, hasPerm } = useApp();
  const [data, setData] = useState<ListingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftHours, setDraftHours] = useState<OperatingHour[]>([]);
  const [savingHours, setSavingHours] = useState(false);
  const [hoursDirty, setHoursDirty] = useState(false);

  // Menu Management state
  const [activeMenuId, setActiveMenuId] = useState<string>('');
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState<'main' | 'lunch' | 'seasonal' | 'drinks' | 'tasting'>('seasonal');
  const [mSchedule, setMSchedule] = useState('Daily · 18:00 – 22:30');
  const [mDesc, setMDesc] = useState('');
  const [deleteMenuTarget, setDeleteMenuTarget] = useState<Menu | null>(null);

  // Add / Edit Menu Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [iName, setIName] = useState('');
  const [iDesc, setIDesc] = useState('');
  const [iPrice, setIPrice] = useState('2200');
  const [iCatId, setICatId] = useState('');
  const [iPrep, setIPrep] = useState('');
  const [iDiet, setIDiet] = useState('');
  const [deleteItemTarget, setDeleteItemTarget] = useState<MenuItem | null>(null);

  // Reservation modal
  const [resModalOpen, setResModalOpen] = useState(false);
  const [resFilter, setResFilter] = useState('all');
  const [rGuest, setRGuest] = useState('');
  const [rEmail, setREmail] = useState('');
  const [rPhone, setRPhone] = useState('+251 91 100 0000');
  const [rParty, setRParty] = useState(2);
  const [rDate, setRDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rTime, setRTime] = useState('19:30');
  const [rTable, setRTable] = useState('T-08');
  const [rNotes, setRNotes] = useState('');

  // Reassign Table Modal
  const [tableTarget, setTableTarget] = useState<Reservation | null>(null);
  const [newTableNum, setNewTableNum] = useState('');

  // Row Detail Modals
  const [detailDish, setDetailDish] = useState<MenuItem | null>(null);
  const [detailRes, setDetailRes] = useState<Reservation | null>(null);

  // Profile form
  const [profName, setProfName] = useState('');
  const [profDesc, setProfDesc] = useState('');
  const [profLoc, setProfLoc] = useState('');
  const [profRelLoc, setProfRelLoc] = useState('');
  const [profLat, setProfLat] = useState<number | null>(9.0192);
  const [profLng, setProfLng] = useState<number | null>(38.7618);
  const [profEmail, setProfEmail] = useState('');
  const [profPhone, setProfPhone] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ListingPayload>(`/listings/${listingId}`);
      setData(res);
      if (!activeMenuId && res.menus[0]) {
        setActiveMenuId(res.menus[0].id);
      }
      setProfName(res.listing.name);
      setProfDesc(res.listing.description);
      setProfLoc(res.listing.location);
      setProfRelLoc(res.listing.relativeLocation || '');
      setProfLat(res.listing.latitude ?? 9.0192);
      setProfLng(res.listing.longitude ?? 38.7618);
      setProfEmail(res.listing.contactEmail);
      setProfPhone(res.listing.contactPhone);
      setDraftHours(res.operatingHours || []);
      setHoursDirty(false);
    } catch (err: any) {
      setError(err.message || 'Unable to load listing workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [listingId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Workspace unavailable.'} onRetry={load} />;

  const { listing, relationships, menus, categories, menuItems, reservations, operatingHours, activities, canEdit } = data;
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayReservations = reservations.filter((r) => r.reservationDate === todayStr && r.status !== 'cancelled');
  const upcomingReservations = reservations.filter((r) => r.reservationDate > todayStr && r.status !== 'cancelled');
  const activeItemsCount = menuItems.filter((i) => i.available).length;
  const unavailableItemsCount = menuItems.filter((i) => !i.available).length;
  const pendingResCount = reservations.filter((r) => r.status === 'pending').length;

  const currentMenu = menus.find((m) => m.id === activeMenuId) || menus[0];
  const currentMenuCategories = categories.filter((c) => c.menuId === currentMenu?.id);
  const currentMenuItems = menuItems.filter(
    (i) => i.menuId === currentMenu?.id && (activeCatId === 'all' || i.categoryId === activeCatId)
  );

  const handleCreateMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ id: string }>(`/listings/${listing.id}/menus`, {
        method: 'POST',
        body: {
          name: mName,
          menuType: mType,
          availabilitySchedule: mSchedule,
          description: mDesc,
          defaultCategoryName: 'Seasonal Plates',
        },
      });
      setActiveMenuId(res.id);
      setCreateMenuOpen(false);
      setMName('');
      setMDesc('');
      pushToast('success', `Menu "${mName}" created`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to create menu', err.message);
    }
  };

  const handleToggleMenuPublish = async (menu: Menu) => {
    const next = menu.status === 'published' ? 'draft' : 'published';
    await apiRequest(`/menus/${menu.id}`, { method: 'PATCH', body: { status: next } });
    pushToast('success', `${menu.name} ${next === 'published' ? 'published' : 'unpublished'}`);
    bumpDataVersion();
  };

  const handleDuplicateMenu = async (menu: Menu) => {
    const res = await apiRequest<{ id: string }>(`/menus/${menu.id}/duplicate`, { method: 'POST' });
    setActiveMenuId(res.id);
    pushToast('success', `Duplicated "${menu.name}" as draft`);
    bumpDataVersion();
  };

  const handleDeleteMenu = async () => {
    if (!deleteMenuTarget) return;
    await apiRequest(`/menus/${deleteMenuTarget.id}`, { method: 'DELETE' });
    pushToast('info', `Menu "${deleteMenuTarget.name}" deleted`);
    setDeleteMenuTarget(null);
    setActiveMenuId('');
    bumpDataVersion();
  };

  const openAddItem = () => {
    setEditingItem(null);
    setIName('');
    setIDesc('');
    setIPrice('2200');
    setICatId(currentMenuCategories[0]?.id || '');
    setIPrep('');
    setIDiet('');
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItem) => {
    setEditingItem(item);
    setIName(item.name);
    setIDesc(item.description);
    setIPrice(String(item.price));
    setICatId(item.categoryId);
    setIPrep(item.prepNotes);
    setIDiet(item.dietaryTags.join(', '));
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = iDiet
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    try {
      if (editingItem) {
        await apiRequest(`/menu-items/${editingItem.id}`, {
          method: 'PATCH',
          body: {
            name: iName,
            description: iDesc,
            price: Number(iPrice),
            prepNotes: iPrep,
            dietaryTags: tags,
          },
        });
        pushToast('success', `Updated "${iName}"`);
      } else if (currentMenu) {
        await apiRequest(`/menus/${currentMenu.id}/items`, {
          method: 'POST',
          body: {
            categoryId: iCatId || currentMenuCategories[0]?.id,
            name: iName,
            description: iDesc,
            price: Number(iPrice),
            currency: 'ETB',
            available: true,
            dietaryTags: tags,
            prepNotes: iPrep,
          },
        });
        pushToast('success', `Added "${iName}" to ${currentMenu.name}`);
      }
      setItemModalOpen(false);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to save dish', err.message);
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    await apiRequest(`/menu-items/${item.id}`, {
      method: 'PATCH',
      body: { available: !item.available },
    });
    pushToast('info', `${item.name} marked ${!item.available ? 'available' : 'unavailable'}`);
    bumpDataVersion();
  };

  const handleDeleteItem = async () => {
    if (!deleteItemTarget) return;
    await apiRequest(`/menu-items/${deleteItemTarget.id}`, { method: 'DELETE' });
    pushToast('info', `Deleted "${deleteItemTarget.name}"`);
    setDeleteItemTarget(null);
    bumpDataVersion();
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/listings/${listing.id}/reservations`, {
        method: 'POST',
        body: {
          guestName: rGuest,
          guestEmail: rEmail,
          guestPhone: rPhone,
          partySize: rParty,
          reservationDate: rDate,
          reservationTime: rTime,
          tableNumber: rTable,
          specialRequests: rNotes,
        },
      });
      pushToast('success', `Table ${rTable} reserved for ${rGuest}`);
      setResModalOpen(false);
      setRGuest('');
      setREmail('');
      setRNotes('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Booking failed', err.message);
    }
  };

  const handleResStatus = async (res: Reservation, status: Reservation['status']) => {
    await apiRequest(`/reservations/${res.id}`, { method: 'PATCH', body: { status } });
    pushToast('success', `${res.guestName} marked ${status}`);
    bumpDataVersion();
  };

  const handleReassignTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableTarget) return;
    await apiRequest(`/reservations/${tableTarget.id}`, {
      method: 'PATCH',
      body: { tableNumber: newTableNum },
    });
    pushToast('success', `Reassigned ${tableTarget.guestName} to ${newTableNum}`);
    setTableTarget(null);
    bumpDataVersion();
  };

  const handleToggleHour = async (h: OperatingHour, nextOpen: boolean) => {
    await apiRequest(`/operating-hours/${h.id}`, {
      method: 'PATCH',
      body: { isOpen: nextOpen },
    });
    pushToast('success', `${h.dayOfWeek} updated`);
    bumpDataVersion();
  };

  const handleSaveAllHours = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSavingHours(true);
    try {
      await apiRequest(`/listings/${listing.id}/operating-hours`, {
        method: 'PUT',
        body: {
          hours: draftHours.map((h) => ({
            id: h.id,
            dayOfWeek: h.dayOfWeek,
            isOpen: h.isOpen,
            openTime: h.openTime,
            closeTime: h.closeTime,
            serviceNotes: h.serviceNotes,
          })),
        },
      });
      setHoursDirty(false);
      pushToast('success', 'Operating hours saved', `Weekly schedule updated for ${listing.name}.`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Unable to save operating hours', err?.message);
    } finally {
      setSavingHours(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(`/listings/${listing.id}`, {
      method: 'PATCH',
      body: {
        name: profName,
        description: profDesc,
        location: profLoc,
        relativeLocation: profRelLoc,
        latitude: profLat,
        longitude: profLng,
        contactEmail: profEmail,
        contactPhone: profPhone,
      },
    });
    pushToast('success', 'Restaurant profile saved');
    bumpDataVersion();
  };

  const categoryChartData = categories
    .filter((c) => c.menuId === menus[0]?.id)
    .map((c) => {
      const catItems = menuItems.filter((i) => i.categoryId === c.id);
      const avgPrice = catItems.length
        ? Math.round(catItems.reduce((s, i) => s + i.price, 0) / catItems.length)
        : 0;
      return {
        name: c.name,
        items: catItems.length,
        avgPrice,
      };
    });

  const reservationStatusData = (['confirmed', 'seated', 'completed', 'pending', 'cancelled'] as const).map((st) => ({
    status: st.charAt(0).toUpperCase() + st.slice(1),
    bookings: reservations.filter((r) => r.status === st).length,
    guests: reservations.filter((r) => r.status === st).reduce((s, r) => s + r.partySize, 0),
  }));

  const avgDishPrice = menuItems.length
    ? Math.round(menuItems.reduce((s, i) => s + i.price, 0) / menuItems.length)
    : 0;
  const totalExpectedGuests = reservations
    .filter((r) => r.status !== 'cancelled')
    .reduce((s, r) => s + r.partySize, 0);

  return (
    <div className="space-y-8">
      {section === 'dashboard' && (
        <>
          <PageHeader
            kicker={
              listing.ownerType === 'independent'
                ? `Independent Business · ${listing.independentOwnerName}`
                : `Owned Listing · ${listing.brandName}`
            }
            title={listing.name}
            subtitle="Your restaurant, at a glance."
            action={
              canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/listing/${listing.id}/menu`)}
                    className="h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                  >
                    Manage menus
                  </button>
                  <button
                    type="button"
                    onClick={() => setResModalOpen(true)}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    <SolarIcon name="calendar-add" active size={16} />
                    New reservation
                  </button>
                </div>
              )
            }
          />

          {/* Dining Room Cover + Operational Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5">
              <EditorialCover
                src={listing.coverImage}
                alt={listing.name}
                fallbackTitle={listing.name}
                fallbackIcon="plate"
                className="h-56 lg:h-full min-h-[210px]"
              />
            </div>
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => navigate(`/listing/${listing.id}/reservations`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 cursor-pointer"
              >
                <div className="text-xs text-muted">Today's reservations</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{todayReservations.length}</div>
                <div className="text-xs text-muted mt-1">
                  {todayReservations.reduce((s, r) => s + r.partySize, 0)} expected guests
                </div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/listing/${listing.id}/reservations`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 cursor-pointer"
              >
                <div className="text-xs text-muted">Upcoming bookings</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{upcomingReservations.length}</div>
                <div className="text-xs text-muted mt-1">{pendingResCount} pending confirmation</div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/listing/${listing.id}/menu`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 cursor-pointer"
              >
                <div className="text-xs text-muted">Active menu items</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-success">{activeItemsCount}</div>
                <div className="text-xs text-muted mt-1">{menus.length} published menus</div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/listing/${listing.id}/menu`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 cursor-pointer"
              >
                <div className="text-xs text-muted">Items unavailable</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-warning">{unavailableItemsCount}</div>
                <div className="text-xs text-muted mt-1">Paused on live menus</div>
              </button>
              <div className="col-span-2 p-5 rounded-2xl bg-surface border border-line flex flex-col justify-between">
                <div className="text-xs text-muted">Approved Brand Link Status</div>
                {relationships.length > 0 ? (
                  <div className="mt-2">
                    <div className="text-sm font-semibold text-ink">
                      Linked with {relationships[0].targetBrandName}
                    </div>
                    <p className="text-xs text-muted mt-1">
                      {relationships[0].relationshipType} · Independent ownership preserved under {listing.independentOwnerName}.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted mt-2">Operating standalone with no active brand links.</p>
                )}
              </div>
            </div>
          </div>

          {/* Today's Reservation Schedule & Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Today's reservation schedule</h2>
                  <p className="text-xs text-muted mt-0.5">Lunch & dinner table seatings for {todayStr}.</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/listing/${listing.id}/reservations`)}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  All reservations
                </button>
              </div>
              <div className="divide-y divide-line">
                {todayReservations.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => setDetailRes(r)}
                    className="py-3 px-2 -mx-2 rounded-xl hover:bg-elevated/60 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="font-mono text-xs font-semibold text-ink w-12 shrink-0 tabular-nums">
                        {r.reservationTime}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">{r.guestName}</div>
                        <div className="text-xs text-muted truncate">
                          Party of {r.partySize} · Table {r.tableNumber}
                          {r.specialRequests ? ` · ${r.specialRequests}` : ''}
                        </div>
                      </div>
                    </div>
                    <StatusIndicator status={r.status} />
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-5 bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="pb-3 border-b border-line">
                <h2 className="font-editorial text-2xl text-ink">Recent restaurant activity</h2>
                <p className="text-xs text-muted mt-0.5">Scoped exclusively to {listing.name}.</p>
              </div>
              <div className="divide-y divide-line">
                {activities.slice(0, 6).map((a) => (
                  <div key={a.id} className="py-3 text-xs">
                    <div className="font-medium text-ink">{a.activity}</div>
                    <div className="text-muted mt-0.5 flex justify-between">
                      <span>{a.actorName}</span>
                      <span className="tabular-nums">{formatDateTime(a.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {section === 'menu' && (
        <>
          <PageHeader
            kicker={listing.name}
            title="Menu Management"
            subtitle="Create seasonal menus, update pricing, toggle live item availability, and manage dietary notes."
            action={
              canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateMenuOpen(true)}
                    className="h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                  >
                    Create menu
                  </button>
                  <button
                    type="button"
                    onClick={openAddItem}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    <SolarIcon name="add-circle" active size={16} />
                    Add menu item
                  </button>
                </div>
              )
            }
          />

          {/* Menu Selector Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {menus.map((m) => (
              <div
                key={m.id}
                onClick={() => {
                  setActiveMenuId(m.id);
                  setActiveCatId('all');
                }}
                className={`p-5 rounded-2xl border transition-colors cursor-pointer ${
                  currentMenu?.id === m.id
                    ? 'border-accent bg-surface'
                    : 'border-line bg-surface hover:border-muted/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-editorial text-2xl text-ink">{m.name}</h2>
                    <div className="text-xs text-muted mt-0.5">{m.availabilitySchedule}</div>
                  </div>
                  {canEdit && (
                    <ActionMenu
                      ariaLabel={`Actions for ${m.name}`}
                      items={[
                        {
                          label: m.status === 'published' ? 'Unpublish menu' : 'Publish menu',
                          icon: 'check-circle',
                          onClick: () => handleToggleMenuPublish(m),
                        },
                        {
                          label: 'Duplicate menu',
                          icon: 'copy',
                          onClick: () => handleDuplicateMenu(m),
                        },
                        {
                          label: 'Delete menu',
                          icon: 'trash-bin-minimalistic',
                          destructive: true,
                          dividerBefore: true,
                          onClick: () => setDeleteMenuTarget(m),
                        },
                      ]}
                    />
                  )}
                </div>
                <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs">
                  <StatusIndicator status={m.status} />
                  <span className="text-muted tabular-nums">{m.itemCount} items</span>
                </div>
              </div>
            ))}
          </div>

          {/* Category Tabs & Dishes Table */}
          {currentMenu && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface border border-line w-fit">
                <button
                  type="button"
                  onClick={() => setActiveCatId('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    activeCatId === 'all' ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  All categories ({menuItems.filter((i) => i.menuId === currentMenu.id).length})
                </button>
                {currentMenuCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCatId(c.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      activeCatId === c.id ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>

              {currentMenuItems.length === 0 ? (
                <EmptyState
                  icon="book-bookmark"
                  title="No items in this category"
                  description="Add dishes to publish this menu category."
                />
              ) : (
                <div className="bg-surface border border-line rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                          <th className="py-3.5 px-6">Dish</th>
                          <th className="py-3.5 px-4">Category</th>
                          <th className="py-3.5 px-4">Price</th>
                          <th className="py-3.5 px-4">Availability</th>
                          <th className="py-3.5 px-4">Kitchen Notes</th>
                          <th className="py-3.5 px-6 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line text-sm">
                        {currentMenuItems.map((item) => (
                          <tr
                            key={item.id}
                            onClick={() => setDetailDish(item)}
                            className="hover:bg-elevated/60 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-6 font-semibold text-ink">
                              <div className="flex items-center gap-3">
                                {item.imageUrl && (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-lg object-cover border border-line shrink-0"
                                  />
                                )}
                                <span className="truncate">{item.name}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-muted">{item.categoryName}</td>
                            <td className="py-3.5 px-4 text-sm font-semibold tabular-nums text-ink">
                              {formatCurrency(item.price, item.currency)}
                            </td>
                            <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => handleToggleAvailability(item)}
                                className="cursor-pointer disabled:cursor-default"
                              >
                                <StatusIndicator
                                  status={item.available ? 'active' : 'inactive'}
                                  label={item.available ? 'Available' : 'Unavailable'}
                                />
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-muted">
                              {item.prepNotes || '—'}
                            </td>
                            <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                              {canEdit && (
                                <ActionMenu
                                  ariaLabel={`Actions for ${item.name}`}
                                  items={[
                                    { label: 'View dish details', icon: 'eye', onClick: () => setDetailDish(item) },
                                    { label: 'Edit item & price', icon: 'pen-new-square', onClick: () => openEditItem(item) },
                                    {
                                      label: item.available ? 'Mark unavailable' : 'Mark available',
                                      icon: 'check-circle',
                                      onClick: () => handleToggleAvailability(item),
                                    },
                                    {
                                      label: 'Delete item',
                                      icon: 'trash-bin-minimalistic',
                                      destructive: true,
                                      dividerBefore: true,
                                      onClick: () => setDeleteItemTarget(item),
                                    },
                                  ]}
                                />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {section === 'reservations' && (
        <>
          <PageHeader
            kicker={listing.name}
            title="Reservations"
            subtitle="Manage guest table assignments, seating flow, and special dietary requests."
            action={
              canEdit && (
                <button
                  type="button"
                  onClick={() => setResModalOpen(true)}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  <SolarIcon name="calendar-add" active size={16} />
                  Create reservation
                </button>
              )
            }
          />
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface border border-line w-fit">
            {['all', 'pending', 'confirmed', 'seated', 'completed', 'cancelled'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setResFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                  resFilter === s ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-6">Guest</th>
                    <th className="py-3.5 px-4">Date & Time</th>
                    <th className="py-3.5 px-4">Party</th>
                    <th className="py-3.5 px-4">Table</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Special Requests</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {reservations
                    .filter((r) => resFilter === 'all' || r.status === resFilter)
                    .map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => setDetailRes(r)}
                        className="hover:bg-elevated/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6 font-semibold text-ink">{r.guestName}</td>
                        <td className="py-3.5 px-4 font-mono text-xs text-ink tabular-nums">
                          {r.reservationDate} · {r.reservationTime}
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums text-ink">{r.partySize} guests</td>
                        <td className="py-3.5 px-4 font-mono text-xs text-ink">{r.tableNumber}</td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator status={r.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted">
                          {r.specialRequests || '—'}
                        </td>
                        <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                          {canEdit && (
                            <ActionMenu
                              ariaLabel={`Actions for ${r.guestName}`}
                              items={[
                                { label: 'View booking details', icon: 'eye', onClick: () => setDetailRes(r) },
                                { label: 'Confirm reservation', icon: 'check-circle', onClick: () => handleResStatus(r, 'confirmed') },
                                { label: 'Mark seated', icon: 'armchair-2', onClick: () => handleResStatus(r, 'seated') },
                                { label: 'Mark completed', icon: 'verified-check', onClick: () => handleResStatus(r, 'completed') },
                                {
                                  label: 'Reassign table',
                                  icon: 'shuffle',
                                  onClick: () => {
                                    setTableTarget(r);
                                    setNewTableNum(r.tableNumber);
                                  },
                                },
                                {
                                  label: 'Cancel reservation',
                                  icon: 'close-circle',
                                  destructive: true,
                                  dividerBefore: true,
                                  onClick: () => handleResStatus(r, 'cancelled'),
                                },
                              ]}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'hours' && (
        <>
          <PageHeader
            kicker={listing.name}
            title="Operating Hours"
            subtitle={
              canEdit && hasPerm('listing.update')
                ? 'Edit opening/closing times, open days, and service notes for this operation.'
                : 'Weekly service availability schedule (read-only for your current role).'
            }
            action={
              canEdit && hasPerm('listing.update') ? (
                <button
                  type="button"
                  disabled={savingHours || !hoursDirty}
                  onClick={() => handleSaveAllHours()}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
                >
                  <SolarIcon name="check-circle" active size={16} />
                  {savingHours ? 'Saving hours...' : hoursDirty ? 'Save Operating Hours' : 'Hours Saved'}
                </button>
              ) : undefined
            }
          />

          {canEdit && hasPerm('listing.update') ? (
            <form onSubmit={handleSaveAllHours} className="space-y-4">
              {/* Quick Schedule Presets */}
              <div className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted">Quick Schedule Presets:</span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftHours((prev) =>
                        prev.map((h) => ({ ...h, isOpen: true, openTime: '09:00', closeTime: '18:00' }))
                      );
                      setHoursDirty(true);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    Standard (09:00 – 18:00)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftHours((prev) =>
                        prev.map((h) => ({ ...h, isOpen: true, openTime: '11:30', closeTime: '23:00' }))
                      );
                      setHoursDirty(true);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    Hospitality / Dining (11:30 – 23:00)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftHours((prev) =>
                        prev.map((h) => ({ ...h, isOpen: true, openTime: '00:00', closeTime: '23:59' }))
                      );
                      setHoursDirty(true);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    24 Hours
                  </button>
                  {draftHours[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = draftHours[0];
                        setDraftHours((prev) =>
                          prev.map((h) => ({
                            ...h,
                            isOpen: first.isOpen,
                            openTime: first.openTime,
                            closeTime: first.closeTime,
                            serviceNotes: first.serviceNotes,
                          }))
                        );
                        setHoursDirty(true);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-accent hover:border-accent cursor-pointer"
                    >
                      Copy {draftHours[0].dayOfWeek} to All
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
                {draftHours.map((h, idx) => (
                  <div
                    key={h.id || h.dayOfWeek}
                    className="p-4 px-5 grid grid-cols-1 lg:grid-cols-12 items-center gap-3"
                  >
                    <div className="lg:col-span-3 flex items-center justify-between lg:justify-start gap-3">
                      <span className="font-semibold text-sm text-ink w-24">{h.dayOfWeek}</span>
                      <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={h.isOpen}
                          onChange={(e) => {
                            const nextOpen = e.target.checked;
                            setDraftHours((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, isOpen: nextOpen } : row))
                            );
                            setHoursDirty(true);
                          }}
                          className="w-4 h-4 accent-[#D65D38]"
                        />
                        <span>{h.isOpen ? 'Open' : 'Closed'}</span>
                      </label>
                    </div>

                    <div className="lg:col-span-4 flex items-center gap-2">
                      <input
                        type="time"
                        aria-label={`${h.dayOfWeek} opening time`}
                        disabled={!h.isOpen}
                        value={h.openTime}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDraftHours((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, openTime: v } : row))
                          );
                          setHoursDirty(true);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-elevated border border-line text-xs font-mono text-ink disabled:opacity-45"
                      />
                      <span className="text-xs text-muted">to</span>
                      <input
                        type="time"
                        aria-label={`${h.dayOfWeek} closing time`}
                        disabled={!h.isOpen}
                        value={h.closeTime}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDraftHours((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, closeTime: v } : row))
                          );
                          setHoursDirty(true);
                        }}
                        className="h-9 px-2.5 rounded-xl bg-elevated border border-line text-xs font-mono text-ink disabled:opacity-45"
                      />
                    </div>

                    <div className="lg:col-span-5">
                      <input
                        type="text"
                        aria-label={`${h.dayOfWeek} service notes`}
                        value={h.serviceNotes}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDraftHours((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, serviceNotes: v } : row))
                          );
                          setHoursDirty(true);
                        }}
                        placeholder="Service notes (e.g., Lunch & Dinner · Acoustic Live)"
                        className="w-full h-9 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="px-4 py-3 rounded-xl bg-elevated border border-line text-xs text-muted flex items-center gap-2">
                <SolarIcon name="lock-keyhole" size={15} className="text-muted shrink-0" />
                <span>
                  Read-only schedule — your current role does not hold direct edit authority over {listing.name}&apos;s operating hours.
                </span>
              </div>
              <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
                {operatingHours.map((h) => (
                  <div key={h.id} className="p-4 px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ink">{h.dayOfWeek}</div>
                      <div className="text-xs text-muted">{h.serviceNotes}</div>
                    </div>
                    <span className="font-mono text-xs text-ink tabular-nums">
                      {h.isOpen ? `${h.openTime} – ${h.closeTime}` : 'Closed'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {section === 'profile' && (
        <>
          <PageHeader
            kicker={`Independent Owner: ${listing.independentOwnerName || 'Self-owned'}`}
            title="Restaurant Profile"
            subtitle="Edit Stagioni's public dining details without altering external enterprise relationships."
          />
          <form onSubmit={handleSaveProfile} className="max-w-2xl bg-surface border border-line rounded-2xl p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">Restaurant name</label>
                <input
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Reservation email</label>
                <input
                  type="email"
                  value={profEmail}
                  onChange={(e) => setProfEmail(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Telephone</label>
                <input
                  value={profPhone}
                  onChange={(e) => setProfPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-line">
                <LocationPickerWithMap
                  compactMap
                  label="Location *"
                  value={{
                    address: profLoc,
                    city: 'Addis Ababa',
                    country: 'Ethiopia',
                    relativeLocation: profRelLoc,
                    latitude: profLat,
                    longitude: profLng,
                  }}
                  onChange={(loc) => {
                    setProfLoc(loc.address);
                    setProfRelLoc(loc.relativeLocation);
                    setProfLat(loc.latitude);
                    setProfLng(loc.longitude);
                  }}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Editorial description</label>
              <textarea
                rows={3}
                value={profDesc}
                onChange={(e) => setProfDesc(e.target.value)}
                className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  Save changes
                </button>
              </div>
            )}
          </form>
        </>
      )}

      {section === 'performance' && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6"
        >
          <PageHeader
            kicker={listing.name}
            title="Service Performance"
            subtitle="Interactive menu pricing, category depth, and reservation pipeline analytics."
          />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Total Menu Dishes</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-1.5">{menuItems.length}</div>
              <div className="text-xs text-muted mt-1">{activeItemsCount} live on menus</div>
            </div>
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Average Dish Price</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-1.5">{formatCurrency(avgDishPrice, 'ETB')}</div>
              <div className="text-xs text-muted mt-1">Across {categories.length} categories</div>
            </div>
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Active Bookings</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-1.5">
                {reservations.filter((r) => r.status !== 'cancelled').length}
              </div>
              <div className="text-xs text-muted mt-1">{pendingResCount} awaiting confirmation</div>
            </div>
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Expected Guests</div>
              <div className="text-3xl font-semibold tabular-nums text-success mt-1.5">{totalExpectedGuests}</div>
              <div className="text-xs text-muted mt-1">Across scheduled tables</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Dishes per Menu Category</h2>
                <p className="text-xs text-muted mt-0.5">Culinary balance across your active menu sections.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="items" name="Menu Dishes" fill="var(--accent-primary)" radius={[6, 6, 0, 0]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.16 }}
              className="bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Reservation Volume by Status</h2>
                <p className="text-xs text-muted mt-0.5">Bookings and guest covers across dining stages.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={reservationStatusData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="bookings" name="Reservations" fill="var(--accent-primary)" radius={[6, 6, 0, 0]} barSize={22} />
                    <Bar dataKey="guests" name="Total Guests" fill="#1F7A52" radius={[6, 6, 0, 0]} barSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.section>
          </div>
        </motion.div>
      )}

      {/* Create Menu Modal */}
      <Modal
        open={createMenuOpen}
        onClose={() => setCreateMenuOpen(false)}
        title="Create menu"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateMenuOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-menu-form"
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Create menu
            </button>
          </>
        }
      >
        <form id="create-menu-form" onSubmit={handleCreateMenu} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Menu name *</label>
            <input
              required
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="e.g. Seasonal Truffle Menu"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Menu type</label>
            <select
              value={mType}
              onChange={(e) => setMType(e.target.value as any)}
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            >
              <option value="seasonal">Seasonal Menu</option>
              <option value="main">Main Menu</option>
              <option value="lunch">Lunch Menu</option>
              <option value="tasting">Tasting Menu</option>
              <option value="drinks">Wine & Drinks</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Availability schedule</label>
            <input
              value={mSchedule}
              onChange={(e) => setMSchedule(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={mDesc}
              onChange={(e) => setMDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Menu Confirmation Modal */}
      <Modal
        open={Boolean(deleteMenuTarget)}
        onClose={() => setDeleteMenuTarget(null)}
        title={`Delete ${deleteMenuTarget?.name || 'menu'}`}
        description="Deleting this menu permanently removes it and all its items from published guest displays. This action cannot be undone."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteMenuTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteMenu}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium cursor-pointer"
            >
              Delete menu permanently
            </button>
          </>
        }
      >
        <p className="text-xs text-muted">
          Affected items: <strong className="text-ink tabular-nums">{deleteMenuTarget?.itemCount}</strong> dishes.
        </p>
      </Modal>

      {/* Add/Edit Menu Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add menu item'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="menu-item-form"
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Save item
            </button>
          </>
        }
      >
        <form id="menu-item-form" onSubmit={handleSaveItem} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Dish name *</label>
            <input
              required
              value={iName}
              onChange={(e) => setIName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Price (ETB) *</label>
            <input
              type="number"
              required
              min={50}
              value={iPrice}
              onChange={(e) => setIPrice(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
            />
          </div>
          {!editingItem && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink mb-1">Category</label>
              <select
                value={iCatId}
                onChange={(e) => setICatId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              >
                {currentMenuCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={iDesc}
              onChange={(e) => setIDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Dietary tags (comma-separated)</label>
            <input
              value={iDiet}
              onChange={(e) => setIDiet(e.target.value)}
              placeholder="Vegetarian, Gluten-Free"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Preparation notes</label>
            <input
              value={iPrep}
              onChange={(e) => setIPrep(e.target.value)}
              placeholder="e.g. Shave truffle tableside"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Delete Item Confirmation */}
      <Modal
        open={Boolean(deleteItemTarget)}
        onClose={() => setDeleteItemTarget(null)}
        title={`Delete ${deleteItemTarget?.name}`}
        description="This permanently removes the dish from the menu."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteItemTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteItem}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium cursor-pointer"
            >
              Delete dish
            </button>
          </>
        }
      >
        <p className="text-xs text-muted">Confirm removal of {deleteItemTarget?.name}.</p>
      </Modal>

      {/* New Reservation Modal */}
      <Modal
        open={resModalOpen}
        onClose={() => setResModalOpen(false)}
        title="Create reservation"
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-res-form"
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Confirm reservation
            </button>
          </>
        }
      >
        <form id="new-res-form" onSubmit={handleCreateReservation} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Guest name *</label>
            <input
              required
              value={rGuest}
              onChange={(e) => setRGuest(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Guest email *</label>
            <input
              type="email"
              required
              value={rEmail}
              onChange={(e) => setREmail(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Phone *</label>
            <input
              required
              value={rPhone}
              onChange={(e) => setRPhone(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Party size</label>
            <input
              type="number"
              min={1}
              max={20}
              value={rParty}
              onChange={(e) => setRParty(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Date</label>
            <input
              type="date"
              value={rDate}
              onChange={(e) => setRDate(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Time</label>
            <input
              type="time"
              value={rTime}
              onChange={(e) => setRTime(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Table</label>
            <input
              value={rTable}
              onChange={(e) => setRTable(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm font-mono text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Special requests</label>
            <input
              value={rNotes}
              onChange={(e) => setRNotes(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Reassign Table Modal */}
      <Modal
        open={Boolean(tableTarget)}
        onClose={() => setTableTarget(null)}
        title={`Reassign table for ${tableTarget?.guestName}`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTableTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reassign-table-form"
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Save table
            </button>
          </>
        }
      >
        <form id="reassign-table-form" onSubmit={handleReassignTable}>
          <label className="block text-xs font-medium text-ink mb-1">Table number</label>
          <input
            required
            value={newTableNum}
            onChange={(e) => setNewTableNum(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm font-mono text-ink"
          />
        </form>
      </Modal>

      {/* Dish Detail Modal (row click) */}
      <Modal
        open={Boolean(detailDish)}
        onClose={() => setDetailDish(null)}
        title={detailDish?.name || 'Dish details'}
        description={detailDish ? `${detailDish.categoryName} · ${formatCurrency(detailDish.price, detailDish.currency)}` : undefined}
        size="md"
        footer={
          detailDish && (
            <>
              <button
                type="button"
                onClick={() => setDetailDish(null)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                Close
              </button>
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailDish;
                      setDetailDish(null);
                      handleToggleAvailability(d);
                    }}
                    className="px-4 py-2 rounded-xl border border-line bg-elevated text-xs font-medium text-ink cursor-pointer"
                  >
                    {detailDish.available ? 'Mark unavailable' : 'Mark available'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = detailDish;
                      setDetailDish(null);
                      openEditItem(d);
                    }}
                    className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    Edit dish
                  </button>
                </>
              )}
            </>
          )
        }
      >
        {detailDish && (
          <div className="space-y-4 text-xs">
            {detailDish.imageUrl && (
              <img
                src={detailDish.imageUrl}
                alt={detailDish.name}
                referrerPolicy="no-referrer"
                className="w-full h-44 rounded-xl object-cover border border-line"
              />
            )}
            <p className="text-sm text-ink leading-relaxed">{detailDish.description || 'No description provided.'}</p>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <span className="text-muted block">Price</span>
                <span className="font-semibold text-ink tabular-nums mt-0.5 block">
                  {formatCurrency(detailDish.price, detailDish.currency)}
                </span>
              </div>
              <div>
                <span className="text-muted block">Live Status</span>
                <div className="mt-1">
                  <StatusIndicator
                    status={detailDish.available ? 'active' : 'inactive'}
                    label={detailDish.available ? 'Available' : 'Unavailable'}
                  />
                </div>
              </div>
              <div className="col-span-2">
                <span className="text-muted block">Dietary Information</span>
                <span className="font-medium text-ink mt-0.5 block">
                  {detailDish.dietaryTags.length > 0 ? detailDish.dietaryTags.join(' · ') : 'Standard'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-muted block">Kitchen Notes</span>
                <span className="font-medium text-ink mt-0.5 block">{detailDish.prepNotes || 'No special kitchen notes.'}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Reservation Detail Modal (row click) */}
      <Modal
        open={Boolean(detailRes)}
        onClose={() => setDetailRes(null)}
        title={detailRes?.guestName || 'Reservation details'}
        description={detailRes ? `${detailRes.reservationDate} at ${detailRes.reservationTime} · Table ${detailRes.tableNumber}` : undefined}
        size="md"
        footer={
          detailRes && (
            <>
              <button
                type="button"
                onClick={() => setDetailRes(null)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                Close
              </button>
              {canEdit && detailRes.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    const r = detailRes;
                    setDetailRes(null);
                    handleResStatus(r, 'confirmed');
                  }}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
                >
                  Confirm booking
                </button>
              )}
              {canEdit && detailRes.status === 'confirmed' && (
                <button
                  type="button"
                  onClick={() => {
                    const r = detailRes;
                    setDetailRes(null);
                    handleResStatus(r, 'seated');
                  }}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
                >
                  Mark seated
                </button>
              )}
              {canEdit && detailRes.status === 'seated' && (
                <button
                  type="button"
                  onClick={() => {
                    const r = detailRes;
                    setDetailRes(null);
                    handleResStatus(r, 'completed');
                  }}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
                >
                  Mark completed
                </button>
              )}
            </>
          )
        }
      >
        {detailRes && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <span className="text-muted block">Guest Email</span>
                <span className="font-medium text-ink mt-0.5 block">{detailRes.guestEmail}</span>
              </div>
              <div>
                <span className="text-muted block">Phone</span>
                <span className="font-medium text-ink mt-0.5 block">{detailRes.guestPhone}</span>
              </div>
              <div>
                <span className="text-muted block">Party Size</span>
                <span className="font-semibold text-ink tabular-nums mt-0.5 block">{detailRes.partySize} guests</span>
              </div>
              <div>
                <span className="text-muted block">Assigned Table</span>
                <span className="font-mono font-semibold text-ink mt-0.5 block">{detailRes.tableNumber}</span>
              </div>
              <div>
                <span className="text-muted block">Booking Status</span>
                <div className="mt-1"><StatusIndicator status={detailRes.status} /></div>
              </div>
              <div>
                <span className="text-muted block">Date & Time</span>
                <span className="font-mono text-ink mt-0.5 block">{detailRes.reservationDate} · {detailRes.reservationTime}</span>
              </div>
              <div className="col-span-2">
                <span className="text-muted block">Special Requests</span>
                <span className="font-medium text-ink mt-0.5 block">{detailRes.specialRequests || 'None'}</span>
              </div>
            </div>
            {canEdit && detailRes.status !== 'cancelled' && detailRes.status !== 'completed' && (
              <div className="flex items-center justify-between pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    const r = detailRes;
                    setDetailRes(null);
                    setTableTarget(r);
                    setNewTableNum(r.tableNumber);
                  }}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  Reassign table
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const r = detailRes;
                    setDetailRes(null);
                    handleResStatus(r, 'cancelled');
                  }}
                  className="text-xs font-medium text-danger hover:underline cursor-pointer"
                >
                  Cancel reservation
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
