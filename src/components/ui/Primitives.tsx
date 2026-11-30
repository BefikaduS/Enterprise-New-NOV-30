import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { SolarIcon } from './SolarIcon';
import type { RoleType } from '../../types/domain';

// ============================================================
// FORMATTERS
// ============================================================

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  if (currency === 'ETB') {
    return `${amount.toLocaleString('en-US', { maximumFractionDigits: 0 })} ETB`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ============================================================
// SHARED BODY SCROLL LOCK (PREVENTS BACKGROUND SCROLLING)
// ============================================================

let activeScrollLocks = 0;
let savedScrollY = 0;

export function useLockBodyScroll(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof window === 'undefined') return;
    activeScrollLocks += 1;
    if (activeScrollLocks === 1) {
      savedScrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.top = `-${savedScrollY}px`;
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
    }
    return () => {
      activeScrollLocks = Math.max(0, activeScrollLocks - 1);
      if (activeScrollLocks === 0) {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        document.body.style.paddingRight = '';
        window.scrollTo(0, savedScrollY);
      }
    };
  }, [locked]);
}

// ============================================================
// ROLE ICONS & LABELS (DISTINCT SOLAR ICON PER ROLE)
// ============================================================

export const ROLE_META: Record<
  RoleType,
  { label: string; shortLabel: string; icon: string; tone: string }
> = {
  super_admin: {
    label: 'Super Admin',
    shortLabel: 'Platform Governance',
    icon: 'crown-star',
    tone: 'text-accent',
  },
  enterprise_head_office_admin: {
    label: 'Head Office Admin',
    shortLabel: 'Head Office',
    icon: 'buildings-2',
    tone: 'text-info',
  },
  brand_admin: {
    label: 'Brand Admin',
    shortLabel: 'Brand Workspace',
    icon: 'medal-star',
    tone: 'text-warning',
  },
  listing_manager: {
    label: 'Venue Manager',
    shortLabel: 'Independent Venue',
    icon: 'shop-2',
    tone: 'text-success',
  },
  branch_manager: {
    label: 'Branch Manager',
    shortLabel: 'Branch Operations',
    icon: 'city',
    tone: 'text-ink',
  },
};

export function getRoleIcon(role?: string | null): string {
  if (!role) return 'user-circle';
  return (ROLE_META as Record<string, { icon: string }>)[role]?.icon || 'user-circle';
}

export const RoleIconLabel: React.FC<{
  role: RoleType | string;
  showText?: boolean;
  size?: number;
}> = ({ role, showText = true, size = 15 }) => {
  const meta = (ROLE_META as Record<string, { label: string; icon: string; tone: string }>)[role] || {
    label: role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    icon: 'user-circle',
    tone: 'text-muted',
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink whitespace-nowrap">
      <SolarIcon name={meta.icon} active size={size} className={meta.tone} />
      {showText && <span>{meta.label}</span>}
    </span>
  );
};

// ============================================================
// LAYOUT & STATUS PRIMITIVES
// ============================================================

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  kicker?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, kicker, action }) => (
  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-6 mb-6 border-b border-line">
    <div className="min-w-0">
      {kicker && (
        <p className="text-xs font-medium text-muted mb-1 tracking-wide">{kicker}</p>
      )}
      <h1 className="font-editorial text-3xl sm:text-4xl text-ink leading-tight tracking-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-1.5 text-sm text-muted max-w-2xl leading-relaxed">{subtitle}</p>
      )}
    </div>
    {action && <div className="flex items-center gap-2.5 shrink-0">{action}</div>}
  </div>
);

export const StatusIndicator: React.FC<{
  status: string;
  label?: string;
}> = ({ status, label }) => {
  const s = status.toLowerCase();
  let tone = 'text-muted';
  let icon = 'record-circle';

  if (['active', 'approved', 'published', 'confirmed', 'completed', 'activated', 'success', 'delivered', 'seated'].includes(s)) {
    tone = 'text-success';
    icon = 'check-circle';
  } else if (['draft', 'pending', 'pending_activation', 'expiring', 'expiring_soon', 'past_due', 'inactive'].includes(s)) {
    tone = 'text-warning';
    icon = 'clock-circle';
  } else if (['suspended', 'declined', 'revoked', 'cancelled', 'no_show', 'denied', 'failure', 'expired'].includes(s)) {
    tone = 'text-danger';
    icon = 'danger-circle';
  } else if (['archived', 'unlinked', 'superseded'].includes(s)) {
    tone = 'text-muted';
    icon = 'archive-minimalistic';
  }

  const display =
    label ||
    status
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${tone}`}>
      <SolarIcon name={icon} active size={14} />
      <span>{display}</span>
    </span>
  );
};

// ============================================================
// THREE-DOT ACTION MENU (PORTALED TO TOP LAYER WITH SMART FLIP)
// ============================================================

export interface ActionMenuItem {
  label: string;
  icon: string;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  dividerBefore?: boolean;
}

export const ActionMenu: React.FC<{
  items: ActionMenuItem[];
  ariaLabel?: string;
}> = ({ items, ariaLabel = 'Record actions' }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; placedAbove: boolean }>({
    top: -9999,
    left: -9999,
    placedAbove: false,
  });

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth || 224;
    const menuHeight = menuRef.current?.offsetHeight || Math.min(320, items.length * 36 + 20);
    const margin = 12;
    const gap = 6;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const shouldPlaceAbove = spaceBelow < menuHeight + margin && spaceAbove > spaceBelow;

    let top = shouldPlaceAbove ? rect.top - menuHeight - gap : rect.bottom + gap;
    top = Math.max(margin, Math.min(top, window.innerHeight - menuHeight - margin));

    let left = rect.right - menuWidth;
    left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));

    setCoords({ top, left, placedAbove: shouldPlaceAbove });
  }, [items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                role="menu"
                initial={{ opacity: 0, y: coords.placedAbove ? 4 : -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: coords.placedAbove ? 4 : -4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                style={{ top: coords.top, left: coords.left }}
                onClick={(e) => e.stopPropagation()}
                className="fixed z-[100] w-56 max-h-[70vh] overflow-y-auto rounded-xl bg-surface border border-line shadow-xl py-1.5"
              >
                {items.map((item, idx) => (
                  <React.Fragment key={item.label + idx}>
                    {item.dividerBefore && <div className="my-1 border-t border-line" />}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      title={item.disabled ? item.disabledReason : undefined}
                      onClick={() => {
                        if (item.disabled) return;
                        setOpen(false);
                        item.onClick();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                        item.disabled
                          ? 'opacity-45 cursor-not-allowed text-muted'
                          : item.destructive
                          ? 'text-danger hover:bg-danger/10 cursor-pointer'
                          : 'text-ink hover:bg-elevated cursor-pointer'
                      }`}
                    >
                      <SolarIcon name={item.icon} size={15} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </React.Fragment>
                ))}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div className="relative inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-muted hover:text-ink hover:bg-elevated transition-colors cursor-pointer"
      >
        <SolarIcon name="menu-dots" active={open} size={18} />
      </button>
      {menuPortal}
    </div>
  );
};

// ============================================================
// MODAL (PORTALED, LOCKED BACKGROUND SCROLL, STABLE INPUT FOCUS)
// ============================================================

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, onClose, title, description, size = 'md', children, footer }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  // Keep latest onClose in a ref so typing inside modal inputs NEVER re-runs focus effect!
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLockBodyScroll(open);

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    // Focus modal only once when opened, never stealing focus from inputs while typing
    const raf = window.requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
        dialogRef.current.focus();
      }
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      prevActive?.focus?.();
    };
  }, [open]);

  const widthClass = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-xl',
    lg: 'sm:max-w-2xl',
    xl: 'sm:max-w-4xl',
  }[size];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={() => onCloseRef.current()}
          />
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 16, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full ${widthClass} max-h-[90vh] flex flex-col bg-surface border border-line rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden outline-none`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-line shrink-0">
              <div className="min-w-0">
                <h2 id="modal-title" className="font-editorial text-2xl text-ink leading-snug">
                  {title}
                </h2>
                {description && (
                  <p className="mt-1 text-xs sm:text-sm text-muted leading-relaxed">{description}</p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => onCloseRef.current()}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-muted hover:text-ink hover:bg-elevated transition-colors shrink-0 cursor-pointer"
              >
                <SolarIcon name="close-circle" size={20} />
              </button>
            </div>
            <div className="px-6 py-5 overflow-y-auto overscroll-contain flex-1">{children}</div>
            {footer && (
              <div className="px-6 py-4 bg-elevated border-t border-line flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

// ============================================================
// ANIMATED TACTILE DOCUMENT DROPZONE
// ============================================================

export interface DroppedFilePayload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileHeaderBase64: string;
}

export const DocumentDropzone: React.FC<{
  file: DroppedFilePayload | null;
  onFileSelected: (payload: DroppedFilePayload) => void;
  onClear?: () => void;
  onError?: (plainMessage: string) => void;
  label?: string;
  hint?: string;
  sampleName?: string;
}> = ({
  file,
  onFileSelected,
  onClear,
  onError,
  label = 'Drop your signed contract here',
  hint = 'PDF, DOCX, XLSX, PNG, or JPG up to 10 MB · Verified automatically',
  sampleName = 'Master_Enterprise_Contract_2026.pdf',
}) => {
  const [dragging, setDragging] = useState(false);
  const [hovering, setHovering] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const processFile = (picked: File | null) => {
    if (!picked) return;
    if (picked.size > 10 * 1024 * 1024) {
      onError?.('That file is larger than 10 MB. Please choose a smaller PDF or document file.');
      return;
    }
    const ext = picked.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'docx', 'xlsx', 'png', 'jpg', 'jpeg'].includes(ext)) {
      onError?.('This file type is not supported. Please drop a PDF, Word (DOCX), Excel (XLSX), PNG, or JPG file.');
      return;
    }

    const mimeMap: Record<string, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
    };

    const slice = picked.slice(0, 16);
    const reader = new FileReader();
    reader.onload = () => {
      const arr = new Uint8Array(reader.result as ArrayBuffer);
      let bin = '';
      for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
      onFileSelected({
        fileName: picked.name,
        mimeType: picked.type || mimeMap[ext] || 'application/pdf',
        sizeBytes: picked.size,
        fileHeaderBase64: btoa(bin),
      });
    };
    reader.readAsArrayBuffer(slice);
  };

  const attachSampleContract = (e: React.MouseEvent) => {
    e.stopPropagation();
    onFileSelected({
      fileName: sampleName,
      mimeType: 'application/pdf',
      sizeBytes: 648_200,
      fileHeaderBase64: btoa('%PDF-1.7\n%MeridianContract'),
    });
  };

  return (
    <motion.div
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepthRef.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepthRef.current = 0;
        setDragging(false);
        const dropped = e.dataTransfer.files?.[0] || null;
        processFile(dropped);
      }}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onClick={() => inputRef.current?.click()}
      animate={{
        scale: dragging ? 1.02 : 1,
      }}
      transition={{ type: 'spring', stiffness: 360, damping: 24 }}
      className={`relative overflow-hidden rounded-2xl border-2 border-dashed p-7 text-center cursor-pointer transition-colors ${
        dragging
          ? 'border-accent bg-accent/10 shadow-lg'
          : file
          ? 'border-success/50 bg-success/[0.04]'
          : hovering
          ? 'border-accent/65 bg-elevated'
          : 'border-line bg-elevated/60'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => processFile(e.target.files?.[0] || null)}
      />

      {/* Magnetic corner brackets that tighten when dragging or hovering */}
      {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => {
        const pos =
          corner === 'tl'
            ? 'top-3 left-3 border-t-2 border-l-2 rounded-tl-md'
            : corner === 'tr'
            ? 'top-3 right-3 border-t-2 border-r-2 rounded-tr-md'
            : corner === 'bl'
            ? 'bottom-3 left-3 border-b-2 border-l-2 rounded-bl-md'
            : 'bottom-3 right-3 border-b-2 border-r-2 rounded-br-md';
        return (
          <motion.span
            key={corner}
            aria-hidden="true"
            animate={{
              opacity: dragging ? 1 : hovering ? 0.65 : 0.25,
              scale: dragging ? 1.15 : 1,
            }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            className={`pointer-events-none absolute w-4 h-4 ${pos} ${
              dragging ? 'border-accent' : file ? 'border-success' : 'border-muted'
            }`}
          />
        );
      })}

      {/* Ambient radial glow on drag */}
      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1.15 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none absolute inset-0 bg-radial from-accent/20 via-accent/5 to-transparent"
          />
        )}
      </AnimatePresence>

      <div className="relative z-10 flex flex-col items-center">
        {/* Animated floating paper stack & upload beacon */}
        <div className="relative mb-4 h-16 w-28 flex items-center justify-center">
          {/* Left satellite sheet */}
          <motion.div
            animate={
              dragging
                ? { x: -16, y: -6, rotate: -14, scale: 1.05, opacity: 1 }
                : hovering
                ? { x: -24, y: 2, rotate: -10, scale: 0.94, opacity: 0.85 }
                : { x: -20, y: 4, rotate: -8, scale: 0.9, opacity: 0.55 }
            }
            transition={{ type: 'spring', stiffness: 280, damping: 20 }}
            className="absolute w-10 h-12 rounded-lg bg-surface border border-line shadow-sm flex items-center justify-center text-muted"
          >
            <SolarIcon name="document-text" size={18} />
          </motion.div>

          {/* Right satellite sheet */}
          <motion.div
            animate={
              dragging
                ? { x: 16, y: -6, rotate: 14, scale: 1.05, opacity: 1 }
                : hovering
                ? { x: 24, y: 2, rotate: 10, scale: 0.94, opacity: 0.85 }
                : { x: 20, y: 4, rotate: 8, scale: 0.9, opacity: 0.55 }
            }
            transition={{ type: 'spring', stiffness: 280, damping: 20 }}
            className="absolute w-10 h-12 rounded-lg bg-surface border border-line shadow-sm flex items-center justify-center text-muted"
          >
            <SolarIcon name="file-check" size={18} />
          </motion.div>

          {/* Center hero icon */}
          <motion.div
            animate={
              dragging
                ? { y: [-5, 4, -5], scale: 1.12 }
                : file
                ? { y: 0, scale: 1 }
                : { y: [0, -5, 0] }
            }
            transition={
              dragging
                ? { repeat: Infinity, duration: 0.85, ease: 'easeInOut' }
                : file
                ? { type: 'spring', stiffness: 360, damping: 22 }
                : { repeat: Infinity, duration: 2.8, ease: 'easeInOut' }
            }
            className={`relative z-10 w-14 h-14 rounded-2xl border shadow-md flex items-center justify-center ${
              dragging
                ? 'bg-accent text-white border-accent'
                : file
                ? 'bg-success text-white border-success'
                : 'bg-surface text-accent border-line'
            }`}
          >
            <SolarIcon
              name={dragging ? 'cloud-upload' : file ? 'check-circle' : 'upload-minimalistic'}
              active
              size={28}
            />
          </motion.div>
        </div>

        {file ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-2 max-w-md"
          >
            <p className="text-sm font-semibold text-ink">{file.fileName}</p>
            <p className="text-xs text-success font-medium tabular-nums">
              Ready to upload · {formatBytes(file.sizeBytes)} · File signature verified
            </p>
            <div className="pt-1 flex items-center justify-center gap-3">
              <span className="text-xs text-muted underline">Click or drop another file to replace</span>
              {onClear && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClear();
                  }}
                  className="text-xs font-medium text-danger hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
          </motion.div>
        ) : (
          <div className="space-y-1.5">
            <p className="font-editorial text-2xl text-ink">
              {dragging ? 'Release to attach your contract!' : label}
            </p>
            <p className="text-xs text-muted max-w-sm mx-auto leading-relaxed">{hint}</p>
            <div className="pt-2.5 flex flex-wrap items-center justify-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-surface border border-line text-xs font-medium text-ink shadow-xs">
                <SolarIcon name="folder-open" size={14} className="text-accent" />
                Browse files
              </span>
              <button
                type="button"
                onClick={attachSampleContract}
                className="text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                Or attach sample signed PDF
              </button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

// ============================================================
// EMPTY, LOADING, ERROR, CAPACITY & COVER PRIMITIVES
// ============================================================

export const EmptyState: React.FC<{
  icon: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-14 px-6 border border-dashed border-line rounded-2xl bg-surface">
    <div className="w-12 h-12 rounded-xl bg-elevated border border-line flex items-center justify-center text-muted mb-4">
      <SolarIcon name={icon} size={24} />
    </div>
    <h3 className="font-editorial text-2xl text-ink">{title}</h3>
    <p className="mt-1.5 text-sm text-muted max-w-md">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading records">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-12 rounded-xl skeleton-shimmer border border-line" />
    ))}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-danger/30 bg-danger/5 text-danger text-sm mb-4"
  >
    <div className="flex items-start gap-2.5">
      <SolarIcon name="danger-triangle" active size={18} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-danger/40 hover:bg-danger/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        Try again
      </button>
    )}
  </div>
);

export const CapacityBar: React.FC<{
  used: number;
  max: number;
  unit: string;
}> = ({ used, max, unit }) => {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const isFull = max > 0 && used >= max;
  const isNear = max > 0 && used / max >= 0.75 && !isFull;

  return (
    <div className="w-full min-w-[110px]">
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="tabular-nums font-medium text-ink">
          {used} / {max}
        </span>
        <span className="text-muted">{unit}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-elevated overflow-hidden border border-line">
        <div
          className={`h-full rounded-full transition-all ${
            isFull ? 'bg-danger' : isNear ? 'bg-warning' : 'bg-accent'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const EditorialCover: React.FC<{
  src: string | null | undefined;
  alt: string;
  fallbackTitle: string;
  fallbackIcon?: string;
  className?: string;
}> = ({ src, alt, fallbackTitle, fallbackIcon = 'buildings-2', className = 'h-44' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`w-full ${className} rounded-xl bg-elevated border border-line flex flex-col items-center justify-center gap-2 text-muted`}
      >
        <SolarIcon name={fallbackIcon} size={28} />
        <span className="font-editorial text-lg text-ink">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <div className={`relative w-full ${className} rounded-xl overflow-hidden border border-line bg-elevated`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};
