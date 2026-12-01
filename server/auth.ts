import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import { hashToken } from './security.ts';
import type { PermissionCode, RoleAssignment, ScopeType, UserProfile } from '../src/types/domain.ts';

export interface AuthenticatedContext {
  user: UserProfile;
  sessionId: string;
  isSuperAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

/**
 * Loads a user's full RBAC profile and merges permissions across all active role assignments.
 * When `preferredAssignmentId` is supplied (stored on `user_sessions.active_assignment_id`),
 * that assignment becomes `primaryAssignment` so workspace switches persist across reloads.
 */
export function loadUserProfile(userId: string, preferredAssignmentId?: string | null): UserProfile | null {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!u) return null;

  const rawAssignments = db
    .prepare(
      `SELECT * FROM role_assignments WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC`
    )
    .all(userId) as any[];

  const assignments: RoleAssignment[] = rawAssignments.map((a) => {
    const entRow = a.enterprise_id
      ? (db.prepare('SELECT type FROM enterprises WHERE id = ?').get(a.enterprise_id) as { type: 'holding_group' | 'single_enterprise' } | undefined)
      : undefined;
    return {
      id: a.id,
      userId: a.user_id,
      role: a.role,
      scopeType: a.scope_type,
      scopeId: a.scope_id,
      scopeName: a.scope_name,
      enterpriseId: a.enterprise_id,
      enterpriseType: entRow?.type ?? null,
      brandId: a.brand_id,
      listingId: a.listing_id,
      branchId: a.branch_id,
      permissions: JSON.parse(a.permissions_json || '[]'),
      status: a.status,
      createdAt: a.created_at,
    };
  });

  const permSet = new Set<PermissionCode>();
  for (const a of assignments) {
    for (const p of a.permissions) {
      permSet.add(p);
    }
  }

  const preferredAssignment = preferredAssignmentId
    ? assignments.find((a) => a.id === preferredAssignmentId) || null
    : null;

  const tut = db.prepare('SELECT * FROM tutorial_progress WHERE user_id = ?').get(userId) as any;

  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    phone: u.phone,
    jobTitle: u.job_title,
    accountStatus: u.account_status,
    invitationStatus: u.invitation_status,
    mfaEnabled: Boolean(u.mfa_enabled),
    themePreference: u.theme_preference || 'light',
    language: u.language || 'English (US)',
    timezone: u.timezone || 'Africa/Addis_Ababa (EAT)',
    dateFormat: u.date_format || 'MMM D, YYYY',
    numberFormat: u.number_format || '1,234.56',
    notificationPrefs: JSON.parse(
      u.notification_prefs || '{"email":true,"security":true,"operational":true,"assignments":true}'
    ),
    lastActiveAt: u.last_active_at,
    createdAt: u.created_at,
    assignments,
    primaryAssignment: preferredAssignment || assignments[0] || null,
    effectivePermissions: Array.from(permSet),
    tutorialCompleted: Boolean(tut?.completed),
    tutorialStep: tut?.current_step ?? 0,
  };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function recordAuditLog(params: {
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  resource: string;
  resourceId: string;
  enterpriseId?: string | null;
  enterpriseName?: string | null;
  before?: unknown;
  after?: unknown;
  result?: 'success' | 'denied' | 'failure';
  ipAddress?: string;
}): void {
  const id = `aud-${crypto.randomBytes(6).toString('hex')}`;
  const correlationId = `COR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  db.prepare(
    `INSERT INTO audit_logs (
      id, actor_id, actor_name, actor_role, action, resource, resource_id,
      enterprise_id, enterprise_name, before_json, after_json, result, ip_address, correlation_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.actorId ?? null,
    params.actorName,
    params.actorRole,
    params.action,
    params.resource,
    params.resourceId,
    params.enterpriseId ?? null,
    params.enterpriseName ?? null,
    params.before !== undefined ? JSON.stringify(params.before) : null,
    params.after !== undefined ? JSON.stringify(params.after) : null,
    params.result ?? 'success',
    params.ipAddress ?? '10.24.0.14',
    correlationId,
    new Date().toISOString()
  );
}

export function recordActivityLog(params: {
  scopeType: ScopeType;
  scopeId: string;
  enterpriseId?: string | null;
  brandId?: string | null;
  listingId?: string | null;
  actorName: string;
  activity: string;
  affectedResource: string;
  outcome?: 'completed' | 'declined' | 'pending' | 'blocked';
}): void {
  const id = `act-${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO activity_logs (
      id, scope_type, scope_id, enterprise_id, brand_id, listing_id,
      actor_name, activity, affected_resource, outcome, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.scopeType,
    params.scopeId,
    params.enterpriseId ?? null,
    params.brandId ?? null,
    params.listingId ?? null,
    params.actorName,
    params.activity,
    params.affectedResource,
    params.outcome ?? 'completed',
    new Date().toISOString()
  );
}

export function queueEmailNotification(recipientEmail: string, eventType: string, subject: string): void {
  const id = `eml-${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO email_outbox (id, recipient_email, event_type, subject, status, attempts, created_at)
     VALUES (?, ?, ?, ?, 'delivered', 1, ?)`
  ).run(id, recipientEmail, eventType, subject, new Date().toISOString());
}

export function createNotification(params: {
  userId: string;
  category: 'system' | 'security' | 'invitations' | 'approvals' | 'subscriptions' | 'operations';
  title: string;
  message: string;
  targetRoute?: string | null;
}): void {
  const id = `ntf-${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO notifications (id, user_id, category, title, message, target_route, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    params.userId,
    params.category,
    params.title,
    params.message,
    params.targetRoute ?? null,
    new Date().toISOString()
  );
}

/**
 * Returns the configured session inactivity window in milliseconds.
 * Enforces a minimum 7-day grace window (10,080 minutes) and defaults to 30 days
 * so users are not prematurely logged out during periods of inactivity.
 */
export function getSessionInactivityMs(): number {
  try {
    const row = db.prepare(`SELECT value_json FROM platform_settings WHERE key = 'governance'`).get() as any;
    if (row?.value_json) {
      const parsed = JSON.parse(row.value_json);
      const mins = Number(parsed?.sessionTimeoutMinutes);
      // Enforce at least 7 days (10080 mins) so inactivity never expires prematurely
      if (Number.isFinite(mins) && mins >= 10080) {
        return mins * 60 * 1000;
      }
    }
  } catch {
    // ignore
  }
  // Default: 30 days (1 month) of inactivity
  return 30 * 24 * 60 * 60 * 1000;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }

  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT * FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL`
    )
    .get(tokenHash) as any;

  if (!session) {
    res.status(401).json({ error: 'Session is invalid or has been revoked.' });
    return;
  }
  const inactivityMs = getSessionInactivityMs();
  const lastActivityMs = new Date(session.last_seen_at || session.created_at).getTime();
  const expiresAtMs = new Date(session.expires_at).getTime();
  const effectiveExpiryMs = Math.max(expiresAtMs, lastActivityMs + inactivityMs);
  if (effectiveExpiryMs < Date.now()) {
    res.status(401).json({ error: 'Session has expired after extended inactivity. Please sign in again.' });
    return;
  }

  const profile = loadUserProfile(session.user_id, session.active_assignment_id);
  if (!profile) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  if (profile.accountStatus !== 'active') {
    res.status(403).json({
      error:
        profile.accountStatus === 'suspended'
          ? 'This administrator account is suspended.'
          : 'Account activation is required before accessing the workspace.',
    });
    return;
  }
  if (profile.assignments.length === 0) {
    res.status(403).json({ error: 'No active organizational role assignments found for this account.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const slidingExpiresIso = new Date(Date.now() + inactivityMs).toISOString();
  db.prepare('UPDATE user_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').run(
    nowIso,
    slidingExpiresIso,
    session.id
  );
  db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(nowIso, profile.id);

  req.auth = {
    user: profile,
    sessionId: session.id,
    isSuperAdmin: profile.assignments.some((a) => a.role === 'super_admin'),
  };
  next();
}

export function hasPermission(ctx: AuthenticatedContext, permission: PermissionCode): boolean {
  if (ctx.isSuperAdmin) return true;
  return ctx.user.effectivePermissions.includes(permission);
}

export function requirePermission(permission: PermissionCode) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(auth, permission)) {
      recordAuditLog({
        actorId: auth.user.id,
        actorName: auth.user.fullName,
        actorRole: auth.user.primaryAssignment?.role || 'unknown',
        action: permission,
        resource: 'AccessControl',
        resourceId: req.path,
        result: 'denied',
        ipAddress: getClientIp(req),
        after: { reason: `Missing required permission ${permission}` },
      });
      res.status(403).json({
        error: `Access denied. Your assigned scope does not include permission "${permission}".`,
      });
      return;
    }
    next();
  };
}

export function canAccessEnterprise(ctx: AuthenticatedContext, enterpriseId: string): boolean {
  if (ctx.isSuperAdmin) return true;
  return ctx.user.assignments.some(
    (a) => a.scopeType === 'enterprise' && a.enterpriseId === enterpriseId
  );
}

export function canAccessBrand(ctx: AuthenticatedContext, brandId: string): boolean {
  if (ctx.isSuperAdmin) return true;
  const brand = db.prepare('SELECT enterprise_id, branch_id FROM brands WHERE id = ?').get(brandId) as any;
  if (!brand) return false;
  return ctx.user.assignments.some(
    (a) =>
      (a.scopeType === 'enterprise' && a.enterpriseId === brand.enterprise_id) ||
      (a.scopeType === 'brand' && a.brandId === brandId) ||
      (brand.branch_id && a.scopeType === 'branch' && a.branchId === brand.branch_id)
  );
}

export function canAccessListing(ctx: AuthenticatedContext, listingId: string): boolean {
  if (ctx.isSuperAdmin) return true;
  const listing = db
    .prepare('SELECT brand_id, enterprise_id, owner_type FROM listings WHERE id = ?')
    .get(listingId) as any;
  if (!listing) return false;

  if (ctx.user.assignments.some((a) => a.scopeType === 'listing' && a.listingId === listingId)) {
    return true;
  }
  if (
    listing.owner_type === 'owned' &&
    ctx.user.assignments.some(
      (a) =>
        (a.scopeType === 'enterprise' && a.enterpriseId === listing.enterprise_id) ||
        (a.scopeType === 'brand' && a.brandId === listing.brand_id)
    )
  ) {
    return true;
  }
  // Check approved linked relationship for read-only brand visibility
  const rel = db
    .prepare(
      `SELECT target_brand_id, target_enterprise_id FROM listing_relationships
       WHERE listing_id = ? AND status = 'approved'`
    )
    .all(listingId) as any[];
  for (const r of rel) {
    if (
      ctx.user.assignments.some(
        (a) =>
          (a.scopeType === 'enterprise' && a.enterpriseId === r.target_enterprise_id) ||
          (a.scopeType === 'brand' && a.brandId === r.target_brand_id)
      )
    ) {
      return true;
    }
  }
  return false;
}

export function canMutateListing(ctx: AuthenticatedContext, listingId: string): boolean {
  if (ctx.isSuperAdmin) return true;
  const listing = db
    .prepare('SELECT brand_id, enterprise_id, owner_type FROM listings WHERE id = ?')
    .get(listingId) as any;
  if (!listing) return false;

  if (ctx.user.assignments.some((a) => a.scopeType === 'listing' && a.listingId === listingId)) {
    return true;
  }
  // Only OWNED listings can be mutated by parent Brand or Head Office; linked independent businesses retain independent ownership!
  if (listing.owner_type === 'owned') {
    return ctx.user.assignments.some(
      (a) =>
        (a.scopeType === 'enterprise' && a.enterpriseId === listing.enterprise_id) ||
        (a.scopeType === 'brand' && a.brandId === listing.brand_id)
    );
  }
  return false;
}

export function canAccessBranch(ctx: AuthenticatedContext, branchId: string): boolean {
  if (ctx.isSuperAdmin) return true;
  const br = db.prepare('SELECT enterprise_id, brand_id FROM branches WHERE id = ?').get(branchId) as any;
  if (!br) return false;
  return ctx.user.assignments.some(
    (a) =>
      (a.scopeType === 'enterprise' && a.enterpriseId === br.enterprise_id) ||
      (a.scopeType === 'brand' && a.brandId === br.brand_id) ||
      (a.scopeType === 'branch' && a.branchId === branchId)
  );
}
