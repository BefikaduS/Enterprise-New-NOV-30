import crypto from 'node:crypto';
import type { Router, Request } from 'express';
import { z } from 'zod';
import { db } from './db.ts';
import {
  canAccessBranch,
  canAccessBrand,
  canAccessEnterprise,
  canAccessListing,
  canMutateListing,
  createNotification,
  getClientIp,
  loadUserProfile,
  queueEmailNotification,
  recordActivityLog,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from './auth.ts';
import { generateTemporaryPassword, hashSecret, ROLE_DEFAULT_PERMISSIONS } from './security.ts';
import type { RoleType, ScopeType } from '../src/types/domain.ts';

/** Maps a `brand_public_listings` database row into the API response shape. */
function mapPublicListingRow(r: any) {
  if (!r) return null;
  const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(r.brand_id) as any;
  const ent = db.prepare('SELECT display_name FROM enterprises WHERE id = ?').get(r.enterprise_id) as any;
  const mgr = r.manager_id ? (db.prepare('SELECT full_name FROM users WHERE id = ?').get(r.manager_id) as any) : null;
  return {
    id: r.id,
    brandId: r.brand_id,
    brandName: brand?.name || '',
    enterpriseId: r.enterprise_id,
    enterpriseName: ent?.display_name || '',
    title: r.title,
    tagline: r.tagline || '',
    category: r.category || '',
    description: r.description || '',
    location: r.location || '',
    relativeLocation: r.relative_location || '',
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    contactEmail: r.contact_email || '',
    contactPhone: r.contact_phone || '',
    website: r.website || '',
    socialLinks: JSON.parse(r.social_links_json || '{}'),
    managerId: r.manager_id || null,
    managerName: mgr?.full_name || null,
    openingHours: JSON.parse(r.opening_hours_json || '[]'),
    amenities: JSON.parse(r.amenities_json || '[]'),
    featuredServices: JSON.parse(r.featured_services_json || '[]'),
    coverImage: r.cover_image || null,
    galleryImages: JSON.parse(r.gallery_images_json || '[]'),
    videoUrl: r.video_url || '',
    status: r.status || 'published',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapBrandDesignRow(d: any) {
  const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(d.brand_id) as any;
  const ent = db.prepare('SELECT display_name, type FROM enterprises WHERE id = ?').get(d.enterprise_id) as any;
  return {
    id: d.id,
    brandId: d.brand_id,
    brandName: brand?.name || '',
    enterpriseId: d.enterprise_id,
    enterpriseName: ent?.display_name || '',
    enterpriseType: ent?.type || null,
    templateId: d.template_id,
    templateName: d.template_name,
    title: d.title,
    version: d.version || 1,
    status: d.status,
    blocks: JSON.parse(d.blocks_json || '[]'),
    themeConfig: JSON.parse(d.theme_config_json || '{}'),
    linkedListingIds: JSON.parse(d.linked_listing_ids_json || '[]'),
    decisionReason: d.decision_reason || null,
    decidedByName: d.decided_by_name || null,
    decidedAt: d.decided_at || null,
    submittedByName: d.submitted_by_name || null,
    submittedAt: d.submitted_at || null,
    parentDesignId: d.parent_design_id || null,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function mapChangeRequestRow(cr: any) {
  const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(cr.brand_id) as any;
  return {
    id: cr.id,
    brandId: cr.brand_id,
    brandName: brand?.name || '',
    enterpriseId: cr.enterprise_id,
    designId: cr.design_id || null,
    requestedById: cr.requested_by_id,
    requestedByName: cr.requested_by_name,
    subject: cr.subject,
    details: cr.details,
    targetSection: cr.target_section || 'General',
    status: cr.status,
    resolutionNote: cr.resolution_note || null,
    resolvedByName: cr.resolved_by_name || null,
    resolvedAt: cr.resolved_at || null,
    createdAt: cr.created_at,
    updatedAt: cr.updated_at,
  };
}

function isHeadOfficeOrSuperAdmin(req: Request, enterpriseId: string): boolean {
  const auth = req.auth!;
  if (auth.isSuperAdmin) return true;
  return auth.user.assignments.some(
    (a) =>
      a.role === 'enterprise_head_office_admin' &&
      a.status === 'active' &&
      a.enterpriseId === enterpriseId
  );
}

/**
 * Registers extended platform routes on `apiRouter`:
 * 1. Unassigned scopes queue, persistent dismissals/clear/restore, & role assignment w/ temporary password
 * 2. Platform-wide listings overview filtered by enterprise type
 * 3. Brand public listing creation & showcase endpoints
 * 4. Head Office Brand Design Studio (v1/v2 versioning, Super Admin approval/decline, & Brand Admin change requests)
 * 5. Multi-brand/branch/business operation switcher & assignable scopes catalog
 * 6. Full platform Operational Attention queue
 */
export function registerExtendedRoutes(apiRouter: Router): void {
  // ============================================================
  // 1. UNASSIGNED SCOPES & MANAGER ASSIGNMENT WITH TEMP PASSWORD
  // ============================================================

  apiRouter.get('/administrators/unassigned-scopes', requireAuth, requirePermission('user.view'), (req, res) => {
    const auth = req.auth!;
    const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
    const brandIds = auth.user.assignments.filter((a) => a.scopeType === 'brand' && a.brandId).map((a) => a.brandId!);

    let enterprises: any[] = [];
    if (auth.isSuperAdmin) {
      enterprises = db
        .prepare(
          `SELECT e.id, e.code, e.display_name, e.head_office_name, e.type
           FROM enterprises e
           WHERE e.status != 'archived'
             AND NOT EXISTS (
               SELECT 1 FROM role_assignments ra
               WHERE ra.enterprise_id = e.id AND ra.role = 'enterprise_head_office_admin' AND ra.status = 'active'
             )
           ORDER BY e.created_at DESC`
        )
        .all();
    } else if (entIds.length > 0) {
      enterprises = db
        .prepare(
          `SELECT e.id, e.code, e.display_name, e.head_office_name, e.type
           FROM enterprises e
           WHERE e.id IN (${entIds.map(() => '?').join(',')})
             AND e.status != 'archived'
             AND NOT EXISTS (
               SELECT 1 FROM role_assignments ra
               WHERE ra.enterprise_id = e.id AND ra.role = 'enterprise_head_office_admin' AND ra.status = 'active'
             )`
        )
        .all(...entIds);
    }

    let brands: any[] = [];
    if (auth.isSuperAdmin) {
      brands = db
        .prepare(
          `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type
           FROM brands b
           JOIN enterprises e ON e.id = b.enterprise_id
           WHERE b.status != 'archived' AND b.assigned_admin_id IS NULL
           ORDER BY b.created_at DESC`
        )
        .all();
    } else if (entIds.length > 0) {
      brands = db
        .prepare(
          `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type
           FROM brands b
           JOIN enterprises e ON e.id = b.enterprise_id
           WHERE b.enterprise_id IN (${entIds.map(() => '?').join(',')}) AND b.status != 'archived' AND b.assigned_admin_id IS NULL
           ORDER BY b.created_at DESC`
        )
        .all(...entIds);
    }

    let listings: any[] = [];
    if (auth.isSuperAdmin) {
      listings = db
        .prepare(
          `SELECT l.id, l.name, l.category, l.brand_id, l.enterprise_id, b.name as brand_name, e.display_name as enterprise_name
           FROM listings l
           LEFT JOIN brands b ON b.id = l.brand_id
           LEFT JOIN enterprises e ON e.id = l.enterprise_id
           WHERE l.owner_type = 'owned' AND l.status != 'archived' AND l.manager_id IS NULL
           ORDER BY l.created_at DESC`
        )
        .all();
    } else if (entIds.length > 0 || brandIds.length > 0) {
      const clauses: string[] = [];
      const params: any[] = [];
      if (entIds.length) {
        clauses.push(`l.enterprise_id IN (${entIds.map(() => '?').join(',')})`);
        params.push(...entIds);
      }
      if (brandIds.length) {
        clauses.push(`l.brand_id IN (${brandIds.map(() => '?').join(',')})`);
        params.push(...brandIds);
      }
      listings = db
        .prepare(
          `SELECT l.id, l.name, l.category, l.brand_id, l.enterprise_id, b.name as brand_name, e.display_name as enterprise_name
           FROM listings l
           LEFT JOIN brands b ON b.id = l.brand_id
           LEFT JOIN enterprises e ON e.id = l.enterprise_id
           WHERE l.owner_type = 'owned' AND l.status != 'archived' AND l.manager_id IS NULL AND (${clauses.join(' OR ')})
           ORDER BY l.created_at DESC`
        )
        .all(...params);
    }

    let branches: any[] = [];
    if (auth.isSuperAdmin) {
      branches = db
        .prepare(
          `SELECT br.id, br.name, br.city, br.brand_id, br.enterprise_id, e.display_name as enterprise_name
           FROM branches br
           JOIN enterprises e ON e.id = br.enterprise_id
           WHERE br.status != 'archived' AND br.manager_id IS NULL
           ORDER BY br.created_at DESC`
        )
        .all();
    } else if (entIds.length > 0) {
      branches = db
        .prepare(
          `SELECT br.id, br.name, br.city, br.brand_id, br.enterprise_id, e.display_name as enterprise_name
           FROM branches br
           JOIN enterprises e ON e.id = br.enterprise_id
           WHERE br.enterprise_id IN (${entIds.map(() => '?').join(',')}) AND br.status != 'archived' AND br.manager_id IS NULL
           ORDER BY br.created_at DESC`
        )
        .all(...entIds);
    }

    const unassignedUsers = (
      db
        .prepare(
          `SELECT u.id FROM users u
           WHERE u.account_status != 'suspended'
             AND NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.user_id = u.id AND ra.status = 'active')
           ORDER BY u.created_at DESC`
        )
        .all() as any[]
    )
      .map((r) => loadUserProfile(r.id))
      .filter(Boolean);

    const dismissedRows = db.prepare('SELECT scope_type, scope_id FROM unassigned_dismissals').all() as Array<{
      scope_type: string;
      scope_id: string;
    }>;
    const isDismissed = (st: string, id: string) =>
      dismissedRows.some((r) => r.scope_type === st && r.scope_id === id);

    const visibleEnterprises = enterprises.filter((e) => !isDismissed('enterprise', e.id));
    const visibleBrands = brands.filter((b) => !isDismissed('brand', b.id));
    const visibleListings = listings.filter((l) => !isDismissed('listing', l.id));
    const visibleBranches = branches.filter((br) => !isDismissed('branch', br.id));

    res.json({
      enterprises: visibleEnterprises.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.display_name,
        headOfficeName: e.head_office_name,
        enterpriseType: e.type,
      })),
      brands: visibleBrands.map((b) => ({
        id: b.id,
        name: b.name,
        category: b.category,
        enterpriseId: b.enterprise_id,
        enterpriseName: b.enterprise_name,
        enterpriseType: b.enterprise_type,
      })),
      listings: visibleListings.map((l) => ({
        id: l.id,
        name: l.name,
        category: l.category,
        brandId: l.brand_id,
        brandName: l.brand_name,
        enterpriseId: l.enterprise_id,
        enterpriseName: l.enterprise_name,
      })),
      branches: visibleBranches.map((br) => ({
        id: br.id,
        name: br.name,
        city: br.city,
        brandId: br.brand_id,
        enterpriseId: br.enterprise_id,
        enterpriseName: br.enterprise_name,
      })),
      unassignedUsers,
      dismissedCount: dismissedRows.length,
    });
  });

  apiRouter.post('/administrators/unassigned-scopes/clear', requireAuth, requirePermission('user.assign_role'), (req, res) => {
    const auth = req.auth!;
    const parsed = z
      .object({
        clearAll: z.boolean().optional().default(false),
        scopeTypes: z.array(z.enum(['enterprise', 'brand', 'listing', 'branch'])).optional(),
        items: z
          .array(
            z.object({
              scopeType: z.enum(['enterprise', 'brand', 'listing', 'branch']),
              scopeId: z.string().min(1),
            })
          )
          .optional(),
      })
      .safeParse(req.body || {});

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid clear request payload.' });
      return;
    }

    const now = new Date().toISOString();
    const insertDismiss = db.prepare(
      `INSERT OR REPLACE INTO unassigned_dismissals (scope_type, scope_id, dismissed_by, created_at) VALUES (?, ?, ?, ?)`
    );

    let clearedCount = 0;
    const d = parsed.data;

    db.transaction(() => {
      if (d.items && d.items.length > 0) {
        for (const item of d.items) {
          insertDismiss.run(item.scopeType, item.scopeId, auth.user.id, now);
          clearedCount += 1;
        }
      } else if (d.clearAll) {
        const allowedTypes = new Set(d.scopeTypes && d.scopeTypes.length > 0 ? d.scopeTypes : ['enterprise', 'brand', 'listing', 'branch']);
        const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
        const brandIds = auth.user.assignments.filter((a) => a.scopeType === 'brand' && a.brandId).map((a) => a.brandId!);

        if (allowedTypes.has('enterprise')) {
          const rows = auth.isSuperAdmin
            ? (db
                .prepare(
                  `SELECT e.id FROM enterprises e WHERE e.status != 'archived'
                   AND NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.enterprise_id = e.id AND ra.role = 'enterprise_head_office_admin' AND ra.status = 'active')`
                )
                .all() as any[])
            : entIds.length
            ? (db
                .prepare(
                  `SELECT e.id FROM enterprises e WHERE e.id IN (${entIds.map(() => '?').join(',')}) AND e.status != 'archived'
                   AND NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.enterprise_id = e.id AND ra.role = 'enterprise_head_office_admin' AND ra.status = 'active')`
                )
                .all(...entIds) as any[])
            : [];
          for (const r of rows) {
            insertDismiss.run('enterprise', r.id, auth.user.id, now);
            clearedCount += 1;
          }
        }

        if (allowedTypes.has('brand')) {
          const rows = auth.isSuperAdmin
            ? (db.prepare(`SELECT id FROM brands WHERE status != 'archived' AND assigned_admin_id IS NULL`).all() as any[])
            : entIds.length
            ? (db
                .prepare(
                  `SELECT id FROM brands WHERE enterprise_id IN (${entIds.map(() => '?').join(',')}) AND status != 'archived' AND assigned_admin_id IS NULL`
                )
                .all(...entIds) as any[])
            : [];
          for (const r of rows) {
            insertDismiss.run('brand', r.id, auth.user.id, now);
            clearedCount += 1;
          }
        }

        if (allowedTypes.has('listing')) {
          const rows = auth.isSuperAdmin
            ? (db.prepare(`SELECT id FROM listings WHERE owner_type = 'owned' AND status != 'archived' AND manager_id IS NULL`).all() as any[])
            : entIds.length || brandIds.length
            ? (db
                .prepare(
                  `SELECT id FROM listings WHERE owner_type = 'owned' AND status != 'archived' AND manager_id IS NULL AND (${[
                    ...(entIds.length ? [`enterprise_id IN (${entIds.map(() => '?').join(',')})`] : []),
                    ...(brandIds.length ? [`brand_id IN (${brandIds.map(() => '?').join(',')})`] : []),
                  ].join(' OR ')})`
                )
                .all(...entIds, ...brandIds) as any[])
            : [];
          for (const r of rows) {
            insertDismiss.run('listing', r.id, auth.user.id, now);
            clearedCount += 1;
          }
        }

        if (allowedTypes.has('branch')) {
          const rows = auth.isSuperAdmin
            ? (db.prepare(`SELECT id FROM branches WHERE status != 'archived' AND manager_id IS NULL`).all() as any[])
            : entIds.length
            ? (db
                .prepare(
                  `SELECT id FROM branches WHERE enterprise_id IN (${entIds.map(() => '?').join(',')}) AND status != 'archived' AND manager_id IS NULL`
                )
                .all(...entIds) as any[])
            : [];
          for (const r of rows) {
            insertDismiss.run('branch', r.id, auth.user.id, now);
            clearedCount += 1;
          }
        }
      }
    })();

    recordAuditLog({
      actorId: auth.user.id,
      actorName: auth.user.fullName,
      actorRole: auth.user.primaryAssignment?.role || 'admin',
      action: 'unassigned_queue.clear',
      resource: 'UnassignedDismissals',
      resourceId: d.clearAll ? 'all' : `${clearedCount}_items`,
      after: { clearedCount, clearAll: d.clearAll, scopeTypes: d.scopeTypes },
      ipAddress: getClientIp(req),
    });

    res.json({ clearedCount });
  });

  apiRouter.post('/administrators/unassigned-scopes/restore', requireAuth, requirePermission('user.assign_role'), (_req, res) => {
    const resDel = db.prepare('DELETE FROM unassigned_dismissals').run();
    res.json({ restoredCount: resDel.changes });
  });

  apiRouter.post('/role-assignments/assign', requireAuth, requirePermission('user.assign_role'), (req, res) => {
    const parsed = z
      .object({
        role: z.enum(['enterprise_head_office_admin', 'brand_admin', 'listing_manager', 'branch_manager']),
        scopeType: z.enum(['enterprise', 'brand', 'listing', 'branch']),
        scopeId: z.string().min(1),
        existingUserId: z.string().optional(),
        fullName: z.string().min(2).optional(),
        email: z.string().email().optional(),
        phone: z.string().optional().default(''),
        jobTitle: z.string().optional().default(''),
        temporaryPassword: z.string().min(8).optional(),
        issueTemporaryPassword: z.boolean().optional().default(true),
        expiryHours: z.number().int().min(4).max(168).default(48),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required assignment fields.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const auth = req.auth!;
    const expectedScopeByRole: Record<string, ScopeType> = {
      enterprise_head_office_admin: 'enterprise',
      brand_admin: 'brand',
      listing_manager: 'listing',
      branch_manager: 'branch',
    };
    if (expectedScopeByRole[d.role] !== d.scopeType) {
      res.status(400).json({ error: 'The selected role does not match the target scope.' });
      return;
    }

    let enterpriseId: string | null = null;
    let brandId: string | null = null;
    let listingId: string | null = null;
    let branchId: string | null = null;
    let scopeName = '';

    if (d.scopeType === 'enterprise') {
      if (!auth.isSuperAdmin && !canAccessEnterprise(auth, d.scopeId)) {
        res.status(403).json({ error: 'Access denied for this enterprise.' });
        return;
      }
      const ent = db.prepare('SELECT id, head_office_name FROM enterprises WHERE id = ?').get(d.scopeId) as any;
      if (!ent) {
        res.status(404).json({ error: 'Enterprise not found.' });
        return;
      }
      enterpriseId = ent.id;
      scopeName = ent.head_office_name;
    } else if (d.scopeType === 'brand') {
      if (!canAccessBrand(auth, d.scopeId)) {
        res.status(403).json({ error: 'Access denied for this brand.' });
        return;
      }
      const brand = db.prepare('SELECT id, name, enterprise_id FROM brands WHERE id = ?').get(d.scopeId) as any;
      if (!brand) {
        res.status(404).json({ error: 'Brand not found.' });
        return;
      }
      enterpriseId = brand.enterprise_id;
      brandId = brand.id;
      scopeName = brand.name;
    } else if (d.scopeType === 'listing') {
      if (!canMutateListing(auth, d.scopeId)) {
        res.status(403).json({ error: 'Access denied for this listing.' });
        return;
      }
      const listing = db.prepare('SELECT id, name, brand_id, enterprise_id FROM listings WHERE id = ?').get(d.scopeId) as any;
      if (!listing) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      enterpriseId = listing.enterprise_id;
      brandId = listing.brand_id;
      listingId = listing.id;
      scopeName = listing.name;
    } else if (d.scopeType === 'branch') {
      if (!canAccessBranch(auth, d.scopeId)) {
        res.status(403).json({ error: 'Access denied for this branch.' });
        return;
      }
      const br = db.prepare('SELECT id, name, brand_id, enterprise_id FROM branches WHERE id = ?').get(d.scopeId) as any;
      if (!br) {
        res.status(404).json({ error: 'Branch not found.' });
        return;
      }
      enterpriseId = br.enterprise_id;
      brandId = br.brand_id;
      branchId = br.id;
      scopeName = br.name;
    }

    if (!d.existingUserId && (!d.fullName || !d.email)) {
      res.status(400).json({ error: 'Select an existing administrator or enter full name and email for a new manager.' });
      return;
    }

    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + d.expiryHours * 3600 * 1000).toISOString();
    let userId = d.existingUserId || '';
    let tempCredToReturn: string | null = null;
    let targetEmail = d.email?.toLowerCase().trim() || '';
    let targetName = d.fullName?.trim() || '';

    const defaultPerms = ROLE_DEFAULT_PERMISSIONS[d.role as RoleType];
    const grantedPerms = auth.isSuperAdmin
      ? defaultPerms
      : defaultPerms.filter((p) => auth.user.effectivePermissions.includes(p));

    db.transaction(() => {
      if (d.existingUserId) {
        const uRow = db.prepare('SELECT * FROM users WHERE id = ?').get(d.existingUserId) as any;
        if (!uRow) throw new Error('Selected administrator account was not found.');
        userId = uRow.id;
        targetEmail = uRow.email;
        targetName = uRow.full_name;
        if (d.issueTemporaryPassword && (uRow.account_status === 'pending_activation' || d.temporaryPassword)) {
          const pw = d.temporaryPassword?.trim() || generateTemporaryPassword();
          tempCredToReturn = pw;
          db.prepare('UPDATE temporary_credentials SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
          db.prepare(
            `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, userId, hashSecret(pw), expiresAt, auth.user.id, now);
        }
      } else {
        const existingByEmail = db.prepare('SELECT * FROM users WHERE email = ?').get(targetEmail) as any;
        if (existingByEmail) {
          userId = existingByEmail.id;
          targetName = existingByEmail.full_name;
          if (d.issueTemporaryPassword && (existingByEmail.account_status === 'pending_activation' || d.temporaryPassword)) {
            const pw = d.temporaryPassword?.trim() || generateTemporaryPassword();
            tempCredToReturn = pw;
            db.prepare('UPDATE temporary_credentials SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
            db.prepare(
              `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`
            ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, userId, hashSecret(pw), expiresAt, auth.user.id, now);
          }
        } else {
          userId = `usr-${crypto.randomBytes(5).toString('hex')}`;
          const pw = d.temporaryPassword?.trim() || generateTemporaryPassword();
          tempCredToReturn = pw;
          db.prepare(
            `INSERT INTO users (
              id, email, full_name, phone, job_title, account_status, invitation_status, created_at
            ) VALUES (?, ?, ?, ?, ?, 'pending_activation', 'pending', ?)`
          ).run(userId, targetEmail, targetName, d.phone || '', d.jobTitle || `${scopeName} Manager`, now);

          db.prepare('INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, 0, 0, ?)').run(
            userId,
            now
          );
          db.prepare(
            `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, userId, hashSecret(pw), expiresAt, auth.user.id, now);
        }
      }

      const existingAsg = db
        .prepare(
          `SELECT id FROM role_assignments
           WHERE user_id = ? AND role = ? AND scope_type = ? AND scope_id = ? AND status = 'active'`
        )
        .get(userId, d.role, d.scopeType, d.scopeId) as any;

      if (!existingAsg) {
        db.prepare(
          `INSERT INTO role_assignments (
            id, user_id, role, scope_type, scope_id, scope_name,
            enterprise_id, brand_id, listing_id, branch_id, permissions_json, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
        ).run(
          `asg-${crypto.randomBytes(4).toString('hex')}`,
          userId,
          d.role,
          d.scopeType,
          d.scopeId,
          scopeName,
          enterpriseId,
          brandId,
          listingId,
          branchId,
          JSON.stringify(grantedPerms),
          now
        );
      }

      if (d.scopeType === 'brand' && brandId) {
        db.prepare('UPDATE brands SET assigned_admin_id = ?, updated_at = ? WHERE id = ?').run(userId, now, brandId);
      } else if (d.scopeType === 'listing' && listingId) {
        db.prepare('UPDATE listings SET manager_id = ?, updated_at = ? WHERE id = ?').run(userId, now, listingId);
      } else if (d.scopeType === 'branch' && branchId) {
        db.prepare('UPDATE branches SET manager_id = ?, updated_at = ? WHERE id = ?').run(userId, now, branchId);
      }
      db.prepare('DELETE FROM unassigned_dismissals WHERE scope_type = ? AND scope_id = ?').run(d.scopeType, d.scopeId);
    })();

    recordAuditLog({
      actorId: auth.user.id,
      actorName: auth.user.fullName,
      actorRole: auth.user.primaryAssignment?.role || 'admin',
      action: 'user.assign_role',
      resource: 'RoleAssignment',
      resourceId: d.scopeId,
      enterpriseId,
      after: { userId, email: targetEmail, role: d.role, scopeName },
      ipAddress: getClientIp(req),
    });
    if (enterpriseId) {
      recordActivityLog({
        scopeType: brandId ? 'brand' : 'enterprise',
        scopeId: brandId || enterpriseId,
        enterpriseId,
        brandId,
        listingId,
        actorName: auth.user.fullName,
        activity: `Assigned ${targetName} as ${d.role.replace(/_/g, ' ')} for ${scopeName}`,
        affectedResource: scopeName,
      });
    }
    if (targetEmail) {
      queueEmailNotification(targetEmail, 'administrator_invitation', `Assigned to ${scopeName} on Meridian Enterprise`);
    }

    res.status(201).json({
      administrator: loadUserProfile(userId),
      temporaryCredential: tempCredToReturn,
      expiresAt,
      scopeName,
    });
  });

  // ============================================================
  // 2. PLATFORM LISTINGS OVERVIEW (WITH ENTERPRISE TYPE FILTER)
  // ============================================================

  apiRouter.get('/platform/listings', requireAuth, requirePermission('listing.view'), (req, res) => {
    const auth = req.auth!;
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Platform listings overview is restricted to Super Admins.' });
      return;
    }
    const enterpriseType = req.query.enterpriseType as string | undefined;

    let sql = `
      SELECT l.*, b.name as brand_name, e.display_name as enterprise_name, e.type as enterprise_type,
             u.full_name as manager_name
      FROM listings l
      LEFT JOIN brands b ON b.id = l.brand_id
      LEFT JOIN enterprises e ON e.id = l.enterprise_id
      LEFT JOIN users u ON u.id = l.manager_id
      WHERE l.status != 'archived'
    `;
    const params: any[] = [];
    if (enterpriseType === 'holding_group' || enterpriseType === 'single_enterprise') {
      sql += ' AND e.type = ?';
      params.push(enterpriseType);
    }
    sql += ' ORDER BY l.created_at DESC';

    const listingRows = db.prepare(sql).all(...params) as any[];
    const listings = listingRows.map((l) => ({
      id: l.id,
      brandId: l.brand_id,
      brandName: l.brand_name || null,
      enterpriseId: l.enterprise_id,
      enterpriseName: l.enterprise_name || null,
      enterpriseType: l.enterprise_type || null,
      ownerType: l.owner_type,
      independentOwnerName: l.independent_owner_name,
      name: l.name,
      category: l.category,
      location: l.location,
      status: l.status,
      managerName: l.manager_name || null,
      createdAt: l.created_at,
    }));

    let pubSql = `
      SELECT p.*, b.name as brand_name, e.display_name as enterprise_name, e.type as enterprise_type,
             u.full_name as manager_name
      FROM brand_public_listings p
      JOIN brands b ON b.id = p.brand_id
      JOIN enterprises e ON e.id = p.enterprise_id
      LEFT JOIN users u ON u.id = p.manager_id
    `;
    const pubParams: any[] = [];
    if (enterpriseType === 'holding_group' || enterpriseType === 'single_enterprise') {
      pubSql += ' WHERE e.type = ?';
      pubParams.push(enterpriseType);
    }
    pubSql += ' ORDER BY p.updated_at DESC';
    const publicListings = (db.prepare(pubSql).all(...pubParams) as any[]).map((p) => ({
      ...mapPublicListingRow(p),
      enterpriseType: p.enterprise_type,
    }));

    res.json({ listings, publicListings });
  });

  // ============================================================
  // 3. BRAND PUBLIC LISTING (FULL-PAGE CREATION & PUBLIC VIEW)
  // ============================================================

  apiRouter.get('/brands/:brandId/public-listing', requireAuth, (req, res) => {
    const { brandId } = req.params;
    if (!canAccessBrand(req.auth!, brandId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const brandRow = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    if (!brandRow) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    const ent = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(brandRow.enterprise_id) as any;
    const pubRow = db.prepare('SELECT * FROM brand_public_listings WHERE brand_id = ?').get(brandId) as any;

    const availableManagers = db
      .prepare(
        `SELECT DISTINCT u.id FROM users u
         LEFT JOIN role_assignments ra ON ra.user_id = u.id AND ra.status = 'active'
         WHERE u.account_status != 'suspended'
           AND (ra.enterprise_id = ? OR ra.brand_id = ? OR ra.id IS NULL)
         ORDER BY u.full_name ASC`
      )
      .all(brandRow.enterprise_id, brandId)
      .map((r: any) => loadUserProfile(r.id))
      .filter(Boolean);

    res.json({
      brand: {
        id: brandRow.id,
        name: brandRow.name,
        category: brandRow.category,
        description: brandRow.description,
        website: brandRow.website,
        contactEmail: brandRow.contact_email,
        contactPhone: brandRow.contact_phone,
        coverImage: brandRow.cover_image,
        assignedAdminId: brandRow.assigned_admin_id,
        enterpriseId: brandRow.enterprise_id,
        enterpriseName: ent?.display_name || '',
        enterpriseCity: ent?.city || 'Addis Ababa',
        enterpriseCountry: ent?.country || 'Ethiopia',
        enterpriseAddress: ent?.address || '',
        enterpriseRelativeLocation: ent?.relative_location || '',
        enterpriseLatitude: ent?.latitude ?? null,
        enterpriseLongitude: ent?.longitude ?? null,
        enterpriseSocialLinks: JSON.parse(ent?.social_links_json || '{}'),
      },
      publicListing: mapPublicListingRow(pubRow),
      availableManagers,
    });
  });

  apiRouter.put('/brands/:brandId/public-listing', requireAuth, requirePermission('brand.update'), (req, res) => {
    const { brandId } = req.params;
    if (!canAccessBrand(req.auth!, brandId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    if (!brand) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }

    const parsed = z
      .object({
        title: z.string().min(2),
        tagline: z.string().optional().default(''),
        category: z.string().min(2),
        description: z.string().optional().default(''),
        location: z.string().min(2),
        relativeLocation: z.string().optional().default(''),
        latitude: z.number().nullable().optional(),
        longitude: z.number().nullable().optional(),
        contactEmail: z.string().email(),
        contactPhone: z.string().min(4),
        website: z.string().optional().default(''),
        socialLinks: z.record(z.string(), z.string()).optional().default({}),
        managerId: z.string().nullable().optional(),
        newManager: z
          .object({
            fullName: z.string().min(2),
            email: z.string().email(),
            phone: z.string().optional().default(''),
            temporaryPassword: z.string().min(8).optional(),
          })
          .optional(),
        openingHours: z
          .array(
            z.object({
              day: z.string(),
              isOpen: z.boolean(),
              openTime: z.string(),
              closeTime: z.string(),
              notes: z.string().optional().default(''),
            })
          )
          .default([]),
        amenities: z.array(z.string()).default([]),
        featuredServices: z
          .array(
            z.object({
              id: z.string(),
              title: z.string().min(1),
              description: z.string().optional().default(''),
              priceLabel: z.string().optional().default(''),
              badge: z.string().optional().default(''),
            })
          )
          .default([]),
        coverImage: z.string().nullable().optional(),
        galleryImages: z.array(z.string()).default([]),
        videoUrl: z.string().optional().default(''),
        status: z.enum(['draft', 'published']).default('published'),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required public listing fields.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    let resolvedManagerId = d.managerId || null;
    let tempCred: string | null = null;

    db.transaction(() => {
      if (d.newManager) {
        const emailLower = d.newManager.email.toLowerCase().trim();
        const existingU = db.prepare('SELECT id FROM users WHERE email = ?').get(emailLower) as any;
        if (existingU) {
          resolvedManagerId = existingU.id;
        } else {
          resolvedManagerId = `usr-${crypto.randomBytes(5).toString('hex')}`;
          const pw = d.newManager.temporaryPassword?.trim() || generateTemporaryPassword();
          tempCred = pw;
          db.prepare(
            `INSERT INTO users (
              id, email, full_name, phone, job_title, account_status, invitation_status, created_at
            ) VALUES (?, ?, ?, ?, ?, 'pending_activation', 'pending', ?)`
          ).run(resolvedManagerId, emailLower, d.newManager.fullName.trim(), d.newManager.phone || '', `${brand.name} Brand Manager`, now);

          db.prepare('INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, 0, 0, ?)').run(
            resolvedManagerId,
            now
          );
          const exp = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
          db.prepare(
            `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, resolvedManagerId, hashSecret(pw), exp, req.auth!.user.id, now);
        }

        const hasAsg = db
          .prepare(`SELECT id FROM role_assignments WHERE user_id = ? AND brand_id = ? AND status = 'active'`)
          .get(resolvedManagerId, brandId);
        if (!hasAsg) {
          const perms = req.auth!.isSuperAdmin
            ? ROLE_DEFAULT_PERMISSIONS.brand_admin
            : ROLE_DEFAULT_PERMISSIONS.brand_admin.filter((p) => req.auth!.user.effectivePermissions.includes(p));
          db.prepare(
            `INSERT INTO role_assignments (
              id, user_id, role, scope_type, scope_id, scope_name,
              enterprise_id, brand_id, permissions_json, status, created_at
            ) VALUES (?, ?, 'brand_admin', 'brand', ?, ?, ?, ?, ?, 'active', ?)`
          ).run(
            `asg-${crypto.randomBytes(4).toString('hex')}`,
            resolvedManagerId,
            brandId,
            brand.name,
            brand.enterprise_id,
            brandId,
            JSON.stringify(perms),
            now
          );
        }
        if (!brand.assigned_admin_id) {
          db.prepare('UPDATE brands SET assigned_admin_id = ?, updated_at = ? WHERE id = ?').run(resolvedManagerId, now, brandId);
        }
      } else if (resolvedManagerId && !brand.assigned_admin_id) {
        db.prepare('UPDATE brands SET assigned_admin_id = ?, updated_at = ? WHERE id = ?').run(resolvedManagerId, now, brandId);
      }

      const existing = db.prepare('SELECT id FROM brand_public_listings WHERE brand_id = ?').get(brandId) as any;
      if (existing) {
        db.prepare(
          `UPDATE brand_public_listings SET
            title = ?, tagline = ?, category = ?, description = ?,
            location = ?, relative_location = ?, latitude = ?, longitude = ?,
            contact_email = ?, contact_phone = ?, website = ?, social_links_json = ?,
            manager_id = ?, opening_hours_json = ?, amenities_json = ?, featured_services_json = ?,
            cover_image = ?, gallery_images_json = ?, video_url = ?, status = ?, updated_at = ?
           WHERE brand_id = ?`
        ).run(
          d.title,
          d.tagline,
          d.category,
          d.description,
          d.location,
          d.relativeLocation,
          d.latitude ?? null,
          d.longitude ?? null,
          d.contactEmail,
          d.contactPhone,
          d.website,
          JSON.stringify(d.socialLinks),
          resolvedManagerId,
          JSON.stringify(d.openingHours),
          JSON.stringify(d.amenities),
          JSON.stringify(d.featuredServices),
          d.coverImage ?? null,
          JSON.stringify(d.galleryImages),
          d.videoUrl,
          d.status,
          now,
          brandId
        );
      } else {
        db.prepare(
          `INSERT INTO brand_public_listings (
            id, brand_id, enterprise_id, title, tagline, category, description,
            location, relative_location, latitude, longitude,
            contact_email, contact_phone, website, social_links_json,
            manager_id, opening_hours_json, amenities_json, featured_services_json,
            cover_image, gallery_images_json, video_url, status, created_by_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `pub-${crypto.randomBytes(4).toString('hex')}`,
          brandId,
          brand.enterprise_id,
          d.title,
          d.tagline,
          d.category,
          d.description,
          d.location,
          d.relativeLocation,
          d.latitude ?? null,
          d.longitude ?? null,
          d.contactEmail,
          d.contactPhone,
          d.website,
          JSON.stringify(d.socialLinks),
          resolvedManagerId,
          JSON.stringify(d.openingHours),
          JSON.stringify(d.amenities),
          JSON.stringify(d.featuredServices),
          d.coverImage ?? null,
          JSON.stringify(d.galleryImages),
          d.videoUrl,
          d.status,
          req.auth!.user.id,
          now,
          now
        );
      }
    })();

    const saved = mapPublicListingRow(db.prepare('SELECT * FROM brand_public_listings WHERE brand_id = ?').get(brandId));
    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
      action: 'brand.public_listing_saved',
      resource: 'BrandPublicListing',
      resourceId: saved!.id,
      enterpriseId: brand.enterprise_id,
      after: { brandId, title: saved!.title, status: saved!.status },
      ipAddress: getClientIp(req),
    });
    recordActivityLog({
      scopeType: 'brand',
      scopeId: brandId,
      enterpriseId: brand.enterprise_id,
      brandId,
      actorName: req.auth!.user.fullName,
      activity: `${d.status === 'published' ? 'Published' : 'Saved draft'} public listing for ${brand.name}`,
      affectedResource: saved!.title,
    });

    res.json({ publicListing: saved, temporaryCredential: tempCred });
  });

  /** Updates only Opening & Closing Hours on a brand's public listing when the role permits `brand.update`. */
  apiRouter.patch('/brands/:brandId/public-listing/hours', requireAuth, requirePermission('brand.update'), (req, res) => {
    const { brandId } = req.params;
    if (!canAccessBrand(req.auth!, brandId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM brand_public_listings WHERE brand_id = ?').get(brandId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Public listing not found for this brand.' });
      return;
    }
    const parsed = z
      .object({
        openingHours: z
          .array(
            z.object({
              day: z.string(),
              isOpen: z.boolean(),
              openTime: z.string(),
              closeTime: z.string(),
              notes: z.string().optional().default(''),
            })
          )
          .min(1),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid opening hours schedule.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE brand_public_listings SET opening_hours_json = ?, updated_at = ? WHERE brand_id = ?').run(
      JSON.stringify(parsed.data.openingHours),
      now,
      brandId
    );
    const updated = mapPublicListingRow(
      db.prepare('SELECT * FROM brand_public_listings WHERE brand_id = ?').get(brandId)
    );
    recordActivityLog({
      scopeType: 'brand',
      scopeId: brandId,
      enterpriseId: existing.enterprise_id,
      brandId,
      actorName: req.auth!.user.fullName,
      activity: 'Updated public listing opening & closing hours',
      affectedResource: updated?.title || brandId,
    });

    res.json({ publicListing: updated });
  });

  // ============================================================
  // 4. HEAD OFFICE DRAG-AND-DROP BRAND DESIGN BUILDER & APPROVALS
  // ============================================================

  apiRouter.get('/brand-designs', requireAuth, (req, res) => {
    const auth = req.auth!;
    let designs: any[] = [];
    let changeRequests: any[] = [];

    if (auth.isSuperAdmin) {
      designs = db.prepare('SELECT * FROM brand_designs ORDER BY updated_at DESC').all();
      changeRequests = db.prepare('SELECT * FROM brand_design_change_requests ORDER BY created_at DESC').all();
    } else {
      const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
      const brandIds = auth.user.assignments.filter((a) => a.scopeType === 'brand' && a.brandId).map((a) => a.brandId!);

      if (entIds.length > 0) {
        designs = db
          .prepare(`SELECT * FROM brand_designs WHERE enterprise_id IN (${entIds.map(() => '?').join(',')}) ORDER BY updated_at DESC`)
          .all(...entIds);
        changeRequests = db
          .prepare(`SELECT * FROM brand_design_change_requests WHERE enterprise_id IN (${entIds.map(() => '?').join(',')}) ORDER BY created_at DESC`)
          .all(...entIds);
      } else if (brandIds.length > 0) {
        designs = db
          .prepare(`SELECT * FROM brand_designs WHERE brand_id IN (${brandIds.map(() => '?').join(',')}) ORDER BY updated_at DESC`)
          .all(...brandIds);
        changeRequests = db
          .prepare(`SELECT * FROM brand_design_change_requests WHERE brand_id IN (${brandIds.map(() => '?').join(',')}) ORDER BY created_at DESC`)
          .all(...brandIds);
      }
    }

    res.json({
      designs: designs.map(mapBrandDesignRow),
      changeRequests: changeRequests.map(mapChangeRequestRow),
    });
  });

  apiRouter.get('/brands/:brandId/designs', requireAuth, (req, res) => {
    const { brandId } = req.params;
    if (!canAccessBrand(req.auth!, brandId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const brandRow = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    if (!brandRow) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    const entRow = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(brandRow.enterprise_id) as any;
    const pubListing = mapPublicListingRow(db.prepare('SELECT * FROM brand_public_listings WHERE brand_id = ?').get(brandId));
    const ownedListings = db
      .prepare(`SELECT * FROM listings WHERE brand_id = ? AND owner_type = 'owned' AND status != 'archived'`)
      .all(brandId) as any[];
    const linkedBusinesses = db
      .prepare(
        `SELECT l.id, l.name, l.category, l.description, l.location, l.contact_email, l.contact_phone,
                l.cover_image, l.independent_owner_name, lr.relationship_type
         FROM listing_relationships lr
         JOIN listings l ON l.id = lr.listing_id
         WHERE lr.target_brand_id = ? AND lr.status = 'approved'`
      )
      .all(brandId) as any[];
    const branches = db
      .prepare(`SELECT * FROM branches WHERE brand_id = ? AND status != 'archived' ORDER BY is_headquarters DESC`)
      .all(brandId) as any[];

    const designs = (
      db.prepare('SELECT * FROM brand_designs WHERE brand_id = ? ORDER BY version DESC, updated_at DESC').all(brandId) as any[]
    ).map(mapBrandDesignRow);
    const changeRequests = (
      db.prepare('SELECT * FROM brand_design_change_requests WHERE brand_id = ? ORDER BY created_at DESC').all(brandId) as any[]
    ).map(mapChangeRequestRow);

    res.json({
      brand: {
        id: brandRow.id,
        name: brandRow.name,
        category: brandRow.category,
        description: brandRow.description,
        website: brandRow.website,
        contactEmail: brandRow.contact_email,
        contactPhone: brandRow.contact_phone,
        coverImage: brandRow.cover_image,
        enterpriseId: brandRow.enterprise_id,
        enterpriseName: entRow?.display_name || '',
        enterpriseLogo: entRow?.logo_url || null,
        enterpriseAddress: entRow?.address || '',
        enterpriseCity: entRow?.city || '',
        enterpriseCountry: entRow?.country || '',
        enterpriseRelativeLocation: entRow?.relative_location || '',
        enterpriseSocialLinks: JSON.parse(entRow?.social_links_json || '{}'),
      },
      publicListing: pubListing,
      ownedListings: ownedListings.map((l) => ({
        id: l.id,
        name: l.name,
        category: l.category,
        location: l.location,
        description: l.description,
        coverImage: l.cover_image,
      })),
      linkedBusinesses: linkedBusinesses.map((lb) => ({
        id: lb.id,
        name: lb.name,
        category: lb.category,
        description: lb.description,
        location: lb.location,
        contactEmail: lb.contact_email,
        contactPhone: lb.contact_phone,
        coverImage: lb.cover_image,
        independentOwnerName: lb.independent_owner_name,
        relationshipType: lb.relationship_type,
      })),
      branches: branches.map((br) => ({
        id: br.id,
        name: br.name,
        city: br.city,
        address: br.address,
        isHeadquarters: Boolean(br.is_headquarters),
        enabledServices: JSON.parse(br.enabled_services_json || '[]'),
      })),
      designs,
      changeRequests,
    });
  });

  const blockSchema = z.object({
    id: z.string(),
    type: z.enum([
      'hero',
      'about',
      'hours',
      'location',
      'amenities',
      'featured_services',
      'linked_businesses',
      'owned_venues',
      'gallery',
      'contact_social',
    ]),
    title: z.string(),
    subtitle: z.string().optional(),
    content: z.string().optional(),
    variant: z.enum(['editorial', 'card', 'split', 'minimal']).optional(),
    visible: z.boolean(),
    highlightColor: z.string().optional(),
    selectedLinkedIds: z.array(z.string()).optional(),
  });

  apiRouter.post('/brands/:brandId/designs', requireAuth, (req, res) => {
    const { brandId } = req.params;
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    if (!brand) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    if (!isHeadOfficeOrSuperAdmin(req, brand.enterprise_id)) {
      res.status(403).json({
        error: 'Only Head Office or Super Admin can build customer-facing brand designs. Brand Admins may submit a change request.',
      });
      return;
    }

    const parsed = z
      .object({
        templateId: z.string().min(1),
        templateName: z.string().min(1),
        title: z.string().min(2),
        blocks: z.array(blockSchema).min(1),
        themeConfig: z
          .object({
            accentColor: z.string().optional(),
            layoutStyle: z.enum(['editorial', 'modern', 'executive']).optional(),
            showLinkedBusinesses: z.boolean().optional(),
          })
          .default({}),
        linkedListingIds: z.array(z.string()).default([]),
        submitNow: z.boolean().optional().default(false),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid brand design configuration.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const maxVerRow = db
      .prepare('SELECT MAX(version) as max_v FROM brand_designs WHERE brand_id = ?')
      .get(brandId) as any;
    const existingApproved = db
      .prepare(`SELECT id FROM brand_designs WHERE brand_id = ? AND status = 'approved' ORDER BY version DESC LIMIT 1`)
      .get(brandId) as any;
    const nextVersion = existingApproved ? (maxVerRow?.max_v || 1) + 1 : Math.max(1, (maxVerRow?.max_v || 0) + 1);

    const now = new Date().toISOString();
    const designId = `bdes-${crypto.randomBytes(4).toString('hex')}`;
    const initialStatus = d.submitNow ? 'pending_approval' : 'draft';

    db.prepare(
      `INSERT INTO brand_designs (
        id, brand_id, enterprise_id, template_id, template_name, title, version, status,
        blocks_json, theme_config_json, linked_listing_ids_json,
        submitted_by_name, submitted_at, parent_design_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      designId,
      brandId,
      brand.enterprise_id,
      d.templateId,
      d.templateName,
      d.title.trim(),
      nextVersion,
      initialStatus,
      JSON.stringify(d.blocks),
      JSON.stringify(d.themeConfig),
      JSON.stringify(d.linkedListingIds),
      d.submitNow ? req.auth!.user.fullName : null,
      d.submitNow ? now : null,
      existingApproved?.id || null,
      now,
      now
    );

    if (d.submitNow) {
      createNotification({
        userId: 'usr-super',
        category: 'approvals',
        title: `Brand design v${nextVersion} submitted for ${brand.name}`,
        message: `${req.auth!.user.fullName} submitted "${d.title}" for Super Admin approval.`,
        targetRoute: '/platform/brand-designs',
      });
    }

    const created = mapBrandDesignRow(db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId));
    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: req.auth!.user.primaryAssignment?.role || 'head_office',
      action: d.submitNow ? 'brand_design.submit' : 'brand_design.create',
      resource: 'BrandDesign',
      resourceId: designId,
      enterpriseId: brand.enterprise_id,
      after: { version: nextVersion, status: initialStatus, title: created.title },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ design: created });
  });

  apiRouter.patch('/brand-designs/:designId', requireAuth, (req, res) => {
    const { designId } = req.params;
    const existing = db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Brand design not found.' });
      return;
    }
    if (!isHeadOfficeOrSuperAdmin(req, existing.enterprise_id)) {
      res.status(403).json({
        error: 'Only Head Office or Super Admin can modify brand designs. Brand Admins may submit a change request.',
      });
      return;
    }

    const parsed = z
      .object({
        title: z.string().min(2).optional(),
        blocks: z.array(blockSchema).min(1).optional(),
        themeConfig: z
          .object({
            accentColor: z.string().optional(),
            layoutStyle: z.enum(['editorial', 'modern', 'executive']).optional(),
            showLinkedBusinesses: z.boolean().optional(),
          })
          .optional(),
        linkedListingIds: z.array(z.string()).optional(),
        submitNow: z.boolean().optional().default(false),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid brand design update payload.' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(existing.brand_id) as any;

    // If modifying an already-approved design (e.g. adding or removing sections), create Version N+1 (e.g. v2) requiring new Super Admin approval!
    if (existing.status === 'approved') {
      const maxVerRow = db
        .prepare('SELECT MAX(version) as max_v FROM brand_designs WHERE brand_id = ?')
        .get(existing.brand_id) as any;
      const nextVersion = (maxVerRow?.max_v || existing.version) + 1;
      const newId = `bdes-${crypto.randomBytes(4).toString('hex')}`;
      const nextStatus = d.submitNow ? 'pending_approval' : 'draft';

      db.prepare(
        `INSERT INTO brand_designs (
          id, brand_id, enterprise_id, template_id, template_name, title, version, status,
          blocks_json, theme_config_json, linked_listing_ids_json,
          submitted_by_name, submitted_at, parent_design_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId,
        existing.brand_id,
        existing.enterprise_id,
        existing.template_id,
        existing.template_name,
        d.title ?? existing.title,
        nextVersion,
        nextStatus,
        d.blocks ? JSON.stringify(d.blocks) : existing.blocks_json,
        d.themeConfig ? JSON.stringify(d.themeConfig) : existing.theme_config_json,
        d.linkedListingIds ? JSON.stringify(d.linkedListingIds) : existing.linked_listing_ids_json,
        d.submitNow ? req.auth!.user.fullName : null,
        d.submitNow ? now : null,
        existing.id,
        now,
        now
      );

      if (d.submitNow) {
        createNotification({
          userId: 'usr-super',
          category: 'approvals',
          title: `Brand design v${nextVersion} needs re-approval (${brand?.name || 'Brand'})`,
          message: `${req.auth!.user.fullName} updated the approved design and submitted Version ${nextVersion} for review.`,
          targetRoute: '/platform/brand-designs',
        });
      }

      const createdV2 = mapBrandDesignRow(db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(newId));
      recordAuditLog({
        actorId: req.auth!.user.id,
        actorName: req.auth!.user.fullName,
        actorRole: req.auth!.user.primaryAssignment?.role || 'head_office',
        action: 'brand_design.version_created',
        resource: 'BrandDesign',
        resourceId: newId,
        enterpriseId: existing.enterprise_id,
        after: { version: nextVersion, status: nextStatus, parentDesignId: existing.id },
        ipAddress: getClientIp(req),
      });

      res.json({ design: createdV2, createdNewVersion: true });
      return;
    }

    // Otherwise updating draft or declined design in-place (fixing declined issues keeps same version until approved)
    const nextStatus = d.submitNow ? 'pending_approval' : existing.status === 'declined' ? 'draft' : existing.status;
    db.prepare(
      `UPDATE brand_designs SET
        title = ?, blocks_json = ?, theme_config_json = ?, linked_listing_ids_json = ?,
        status = ?, submitted_by_name = ?, submitted_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      d.title ?? existing.title,
      d.blocks ? JSON.stringify(d.blocks) : existing.blocks_json,
      d.themeConfig ? JSON.stringify(d.themeConfig) : existing.theme_config_json,
      d.linkedListingIds ? JSON.stringify(d.linkedListingIds) : existing.linked_listing_ids_json,
      nextStatus,
      d.submitNow ? req.auth!.user.fullName : existing.submitted_by_name,
      d.submitNow ? now : existing.submitted_at,
      now,
      designId
    );

    if (d.submitNow) {
      createNotification({
        userId: 'usr-super',
        category: 'approvals',
        title: `Brand design v${existing.version} resubmitted for ${brand?.name || 'Brand'}`,
        message: `${req.auth!.user.fullName} submitted "${d.title ?? existing.title}" for Super Admin approval.`,
        targetRoute: '/platform/brand-designs',
      });
    }

    const updated = mapBrandDesignRow(db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId));
    res.json({ design: updated, createdNewVersion: false });
  });

  apiRouter.post('/brand-designs/:designId/submit', requireAuth, (req, res) => {
    const { designId } = req.params;
    const existing = db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Brand design not found.' });
      return;
    }
    if (!isHeadOfficeOrSuperAdmin(req, existing.enterprise_id)) {
      res.status(403).json({ error: 'Only Head Office or Super Admin can submit brand designs.' });
      return;
    }
    if (!['draft', 'declined'].includes(existing.status)) {
      res.status(409).json({ error: `Design is currently ${existing.status}.` });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE brand_designs SET status = 'pending_approval', submitted_by_name = ?, submitted_at = ?, updated_at = ? WHERE id = ?`
    ).run(req.auth!.user.fullName, now, now, designId);

    const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(existing.brand_id) as any;
    createNotification({
      userId: 'usr-super',
      category: 'approvals',
      title: `Brand design v${existing.version} awaiting approval`,
      message: `${req.auth!.user.fullName} submitted "${existing.title}" for ${brand?.name || 'Brand'}.`,
      targetRoute: '/platform/brand-designs',
    });

    res.json({ design: mapBrandDesignRow(db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId)) });
  });

  apiRouter.post('/brand-designs/:designId/decision', requireAuth, (req, res) => {
    if (!req.auth!.isSuperAdmin) {
      res.status(403).json({ error: 'Only Super Admin can approve or decline brand designs.' });
      return;
    }
    const { designId } = req.params;
    const existing = db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Brand design not found.' });
      return;
    }
    const parsed = z
      .object({
        decision: z.enum(['approve', 'decline']),
        reason: z.string().optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Specify approve or decline.' });
      return;
    }
    if (parsed.data.decision === 'decline' && parsed.data.reason.trim().length < 5) {
      res.status(400).json({ error: 'Please provide a clear reason for declining (at least 5 characters).' });
      return;
    }

    const now = new Date().toISOString();
    const nextStatus = parsed.data.decision === 'approve' ? 'approved' : 'declined';
    const reasonText =
      parsed.data.reason.trim() ||
      (nextStatus === 'approved' ? 'Approved by Super Admin for customer-facing publication.' : '');

    db.transaction(() => {
      if (nextStatus === 'approved') {
        db.prepare(
          `UPDATE brand_designs SET status = 'superseded', updated_at = ?
           WHERE brand_id = ? AND id != ? AND status = 'approved'`
        ).run(now, existing.brand_id, designId);
      }
      db.prepare(
        `UPDATE brand_designs SET status = ?, decision_reason = ?, decided_by_name = ?, decided_at = ?, updated_at = ? WHERE id = ?`
      ).run(nextStatus, reasonText, req.auth!.user.fullName, now, now, designId);
    })();

    const brand = db.prepare('SELECT name, assigned_admin_id FROM brands WHERE id = ?').get(existing.brand_id) as any;
    const hoAdmins = db
      .prepare(
        `SELECT DISTINCT user_id FROM role_assignments
         WHERE enterprise_id = ? AND role = 'enterprise_head_office_admin' AND status = 'active'`
      )
      .all(existing.enterprise_id) as any[];
    for (const ho of hoAdmins) {
      createNotification({
        userId: ho.user_id,
        category: 'approvals',
        title: `Brand design v${existing.version} ${nextStatus === 'approved' ? 'approved' : 'declined'}`,
        message:
          nextStatus === 'approved'
            ? `"${existing.title}" for ${brand?.name || 'Brand'} is now live.`
            : `"${existing.title}" was declined: ${reasonText}`,
        targetRoute: `/enterprise/${existing.enterprise_id}/design-builder`,
      });
    }
    if (nextStatus === 'approved' && brand?.assigned_admin_id) {
      createNotification({
        userId: brand.assigned_admin_id,
        category: 'operations',
        title: `Customer-facing design v${existing.version} published`,
        message: `Head Office published "${existing.title}" for ${brand.name}.`,
        targetRoute: `/brand/${existing.brand_id}/design`,
      });
    }

    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: 'Super Admin',
      action: nextStatus === 'approved' ? 'brand_design.approve' : 'brand_design.decline',
      resource: 'BrandDesign',
      resourceId: designId,
      enterpriseId: existing.enterprise_id,
      after: { status: nextStatus, version: existing.version, reason: reasonText },
      ipAddress: getClientIp(req),
    });

    res.json({ design: mapBrandDesignRow(db.prepare('SELECT * FROM brand_designs WHERE id = ?').get(designId)) });
  });

  apiRouter.post('/brands/:brandId/design-change-requests', requireAuth, (req, res) => {
    const { brandId } = req.params;
    if (!canAccessBrand(req.auth!, brandId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    if (!brand) {
      res.status(404).json({ error: 'Brand not found.' });
      return;
    }
    const parsed = z
      .object({
        subject: z.string().min(3),
        details: z.string().min(5),
        targetSection: z.string().optional().default('General'),
        designId: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a subject and clear description of the requested change.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `dcr-${crypto.randomBytes(4).toString('hex')}`;
    db.prepare(
      `INSERT INTO brand_design_change_requests (
        id, brand_id, enterprise_id, design_id, requested_by_id, requested_by_name,
        subject, details, target_section, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    ).run(
      id,
      brandId,
      brand.enterprise_id,
      parsed.data.designId || null,
      req.auth!.user.id,
      req.auth!.user.fullName,
      parsed.data.subject.trim(),
      parsed.data.details.trim(),
      parsed.data.targetSection,
      now,
      now
    );

    const hoAdmins = db
      .prepare(
        `SELECT DISTINCT user_id FROM role_assignments
         WHERE enterprise_id = ? AND role = 'enterprise_head_office_admin' AND status = 'active'`
      )
      .all(brand.enterprise_id) as any[];
    for (const ho of hoAdmins) {
      createNotification({
        userId: ho.user_id,
        category: 'operations',
        title: `Design change request from ${brand.name}`,
        message: `${req.auth!.user.fullName}: ${parsed.data.subject}`,
        targetRoute: `/enterprise/${brand.enterprise_id}/design-builder`,
      });
    }

    recordActivityLog({
      scopeType: 'brand',
      scopeId: brandId,
      enterpriseId: brand.enterprise_id,
      brandId,
      actorName: req.auth!.user.fullName,
      activity: `Requested customer-facing design change: ${parsed.data.subject}`,
      affectedResource: brand.name,
      outcome: 'pending',
    });

    res.status(201).json({
      changeRequest: mapChangeRequestRow(db.prepare('SELECT * FROM brand_design_change_requests WHERE id = ?').get(id)),
    });
  });

  apiRouter.patch('/design-change-requests/:requestId', requireAuth, (req, res) => {
    const { requestId } = req.params;
    const cr = db.prepare('SELECT * FROM brand_design_change_requests WHERE id = ?').get(requestId) as any;
    if (!cr) {
      res.status(404).json({ error: 'Change request not found.' });
      return;
    }
    if (!isHeadOfficeOrSuperAdmin(req, cr.enterprise_id)) {
      res.status(403).json({ error: 'Only Head Office or Super Admin can resolve design change requests.' });
      return;
    }
    const parsed = z
      .object({
        status: z.enum(['resolved', 'dismissed']),
        resolutionNote: z.string().optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE brand_design_change_requests
       SET status = ?, resolution_note = ?, resolved_by_name = ?, resolved_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(parsed.data.status, parsed.data.resolutionNote, req.auth!.user.fullName, now, now, requestId);

    res.json({
      changeRequest: mapChangeRequestRow(db.prepare('SELECT * FROM brand_design_change_requests WHERE id = ?').get(requestId)),
    });
  });

  // ============================================================
  // 5. MULTI-BRAND / MULTI-BRANCH OPERATION SWITCHER & SCOPES CATALOG
  // ============================================================

  function computeAssignmentLandingRoute(asg: {
    role: RoleType;
    enterpriseId?: string | null;
    brandId?: string | null;
    listingId?: string | null;
    branchId?: string | null;
  }): string {
    if (asg.role === 'super_admin') return '/platform/dashboard';
    if (asg.role === 'enterprise_head_office_admin' && asg.enterpriseId) {
      return `/enterprise/${asg.enterpriseId}/dashboard`;
    }
    if (asg.role === 'brand_admin' && asg.brandId) {
      return `/brand/${asg.brandId}/dashboard`;
    }
    if (asg.role === 'listing_manager' && asg.listingId) {
      return `/listing/${asg.listingId}/dashboard`;
    }
    if (asg.role === 'branch_manager' && asg.enterpriseId) {
      return asg.branchId
        ? `/enterprise/${asg.enterpriseId}/branches/${asg.branchId}`
        : `/enterprise/${asg.enterpriseId}/branches`;
    }
    return '/account/profile';
  }

  apiRouter.get('/auth/switchable-workspaces', requireAuth, (req, res) => {
    const auth = req.auth!;
    const activeId = auth.user.primaryAssignment?.id || null;
    const options: any[] = [];
    const seenKeys = new Set<string>();

    // 1. User's explicit active role assignments (switching changes primaryAssignment & full operation)
    for (const a of auth.user.assignments) {
      const route = computeAssignmentLandingRoute(a);
      const roleTitle =
        a.role === 'super_admin'
          ? 'Platform Governance'
          : a.role === 'enterprise_head_office_admin'
          ? 'Head Office Admin'
          : a.role === 'brand_admin'
          ? 'Brand Manager'
          : a.role === 'branch_manager'
          ? 'Branch Manager'
          : 'Business / Venue Manager';
      options.push({
        id: `asg-${a.id}`,
        assignmentId: a.id,
        role: a.role,
        scopeType: a.scopeType,
        scopeId: a.scopeId || a.enterpriseId || a.brandId || a.listingId || a.branchId || 'platform',
        label: a.scopeName,
        sublabel: `${roleTitle} · Assigned operation`,
        category: 'assigned',
        route,
        enterpriseId: a.enterpriseId,
        brandId: a.brandId,
        listingId: a.listingId,
        branchId: a.branchId,
        isActive: a.id === activeId,
      });
      if (a.scopeId) seenKeys.add(`${a.scopeType}:${a.scopeId}`);
    }

    const entIds = auth.user.assignments
      .filter((a) => (a.scopeType === 'enterprise' || a.scopeType === 'branch') && a.enterpriseId)
      .map((a) => a.enterpriseId!);
    const brandIds = auth.user.assignments
      .filter((a) => a.scopeType === 'brand' && a.brandId)
      .map((a) => a.brandId!);

    // 2. Brands within accessible enterprises (or all for Super Admin)
    let brandRows: any[] = [];
    if (auth.isSuperAdmin) {
      brandRows = db
        .prepare(
          `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name
           FROM brands b JOIN enterprises e ON e.id = b.enterprise_id
           WHERE b.status != 'archived' ORDER BY b.name ASC`
        )
        .all();
    } else if (entIds.length > 0 || brandIds.length > 0) {
      const clauses: string[] = [];
      const params: any[] = [];
      if (entIds.length) {
        clauses.push(`b.enterprise_id IN (${entIds.map(() => '?').join(',')})`);
        params.push(...entIds);
      }
      if (brandIds.length) {
        clauses.push(`b.id IN (${brandIds.map(() => '?').join(',')})`);
        params.push(...brandIds);
      }
      brandRows = db
        .prepare(
          `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name
           FROM brands b JOIN enterprises e ON e.id = b.enterprise_id
           WHERE b.status != 'archived' AND (${clauses.join(' OR ')}) ORDER BY b.name ASC`
        )
        .all(...params);
    }

    for (const b of brandRows) {
      if (seenKeys.has(`brand:${b.id}`)) continue;
      seenKeys.add(`brand:${b.id}`);
      options.push({
        id: `brand-${b.id}`,
        role: 'brand_admin',
        scopeType: 'brand',
        scopeId: b.id,
        label: b.name,
        sublabel: `${b.enterprise_name} · ${b.category}`,
        category: 'brand',
        route: `/brand/${b.id}/dashboard`,
        enterpriseId: b.enterprise_id,
        brandId: b.id,
        listingId: null,
        branchId: null,
        isActive: false,
      });
    }

    // 3. Branches in scope
    let branchRows: any[] = [];
    if (auth.isSuperAdmin) {
      branchRows = db
        .prepare(
          `SELECT br.id, br.name, br.city, br.enterprise_id, br.brand_id, e.display_name as enterprise_name
           FROM branches br JOIN enterprises e ON e.id = br.enterprise_id
           WHERE br.status != 'archived' ORDER BY br.name ASC`
        )
        .all();
    } else if (entIds.length > 0) {
      branchRows = db
        .prepare(
          `SELECT br.id, br.name, br.city, br.enterprise_id, br.brand_id, e.display_name as enterprise_name
           FROM branches br JOIN enterprises e ON e.id = br.enterprise_id
           WHERE br.enterprise_id IN (${entIds.map(() => '?').join(',')}) AND br.status != 'archived'
           ORDER BY br.name ASC`
        )
        .all(...entIds);
    }
    for (const br of branchRows) {
      if (seenKeys.has(`branch:${br.id}`)) continue;
      seenKeys.add(`branch:${br.id}`);
      options.push({
        id: `branch-${br.id}`,
        role: 'branch_manager',
        scopeType: 'branch',
        scopeId: br.id,
        label: br.name,
        sublabel: `${br.enterprise_name} · ${br.city} Branch`,
        category: 'branch',
        route: `/enterprise/${br.enterprise_id}/branches/${br.id}`,
        enterpriseId: br.enterprise_id,
        brandId: br.brand_id,
        listingId: null,
        branchId: br.id,
        isActive: false,
      });
    }

    // 4. Owned Businesses / Listings in scope
    let listingRows: any[] = [];
    if (auth.isSuperAdmin) {
      listingRows = db
        .prepare(
          `SELECT l.id, l.name, l.category, l.enterprise_id, l.brand_id, b.name as brand_name
           FROM listings l LEFT JOIN brands b ON b.id = l.brand_id
           WHERE l.status != 'archived' ORDER BY l.name ASC`
        )
        .all();
    } else if (entIds.length > 0 || brandIds.length > 0) {
      const clauses: string[] = [];
      const params: any[] = [];
      if (entIds.length) {
        clauses.push(`l.enterprise_id IN (${entIds.map(() => '?').join(',')})`);
        params.push(...entIds);
      }
      if (brandIds.length) {
        clauses.push(`l.brand_id IN (${brandIds.map(() => '?').join(',')})`);
        params.push(...brandIds);
      }
      listingRows = db
        .prepare(
          `SELECT l.id, l.name, l.category, l.enterprise_id, l.brand_id, b.name as brand_name
           FROM listings l LEFT JOIN brands b ON b.id = l.brand_id
           WHERE l.owner_type = 'owned' AND l.status != 'archived' AND (${clauses.join(' OR ')})
           ORDER BY l.name ASC`
        )
        .all(...params);
    }

    for (const l of listingRows) {
      if (seenKeys.has(`listing:${l.id}`)) continue;
      seenKeys.add(`listing:${l.id}`);
      options.push({
        id: `listing-${l.id}`,
        role: 'listing_manager',
        scopeType: 'listing',
        scopeId: l.id,
        label: l.name,
        sublabel: `${l.brand_name ? `${l.brand_name} · ` : ''}${l.category} Business`,
        category: 'listing',
        route: `/listing/${l.id}/dashboard`,
        enterpriseId: l.enterprise_id,
        brandId: l.brand_id,
        listingId: l.id,
        branchId: null,
        isActive: false,
      });
    }

    res.json({
      activeAssignmentId: activeId,
      options,
    });
  });

  apiRouter.post('/auth/switch-assignment', requireAuth, (req, res) => {
    const auth = req.auth!;
    const parsed = z
      .object({
        assignmentId: z.string().optional(),
        scopeType: z.enum(['platform', 'enterprise', 'brand', 'listing', 'branch']).optional(),
        scopeId: z.string().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid assignment or workspace scope.' });
      return;
    }

    const { assignmentId, scopeType, scopeId } = parsed.data;

    // 1. Direct switch by assignmentId (switches the user's primaryAssignment for their session)
    if (assignmentId) {
      const asg = db
        .prepare(`SELECT * FROM role_assignments WHERE id = ? AND user_id = ? AND status = 'active'`)
        .get(assignmentId, auth.user.id) as any;
      if (!asg) {
        res.status(404).json({ error: 'Selected role assignment was not found or is inactive.' });
        return;
      }

      db.prepare('UPDATE user_sessions SET active_assignment_id = ? WHERE id = ?').run(asg.id, auth.sessionId);
      const updatedUser = loadUserProfile(auth.user.id, asg.id)!;
      const landingRoute = updatedUser.primaryAssignment
        ? computeAssignmentLandingRoute(updatedUser.primaryAssignment)
        : '/platform/dashboard';

      recordAuditLog({
        actorId: auth.user.id,
        actorName: auth.user.fullName,
        actorRole: asg.role,
        action: 'session.switch_workspace',
        resource: 'RoleAssignment',
        resourceId: asg.id,
        enterpriseId: asg.enterprise_id,
        after: { scopeName: asg.scope_name, scopeType: asg.scope_type, role: asg.role },
        ipAddress: getClientIp(req),
      });

      res.json({
        user: updatedUser,
        activeAssignment: updatedUser.primaryAssignment,
        landingRoute,
      });
      return;
    }

    // 2. Switch by scopeType + scopeId (if user also holds an explicit assignment for it, activate it too)
    if (!scopeType || !scopeId) {
      res.status(400).json({ error: 'Provide either assignmentId or scopeType and scopeId.' });
      return;
    }

    if (scopeType === 'enterprise' && !canAccessEnterprise(auth, scopeId) && !auth.user.assignments.some((a) => a.scopeType === 'branch' && a.enterpriseId === scopeId)) {
      res.status(403).json({ error: 'Access denied to this enterprise.' });
      return;
    }
    if (scopeType === 'brand' && !canAccessBrand(auth, scopeId)) {
      res.status(403).json({ error: 'Access denied to this brand.' });
      return;
    }
    if (scopeType === 'listing' && !canAccessListing(auth, scopeId)) {
      res.status(403).json({ error: 'Access denied to this business.' });
      return;
    }
    if (scopeType === 'branch' && !canAccessBranch(auth, scopeId)) {
      res.status(403).json({ error: 'Access denied to this branch.' });
      return;
    }

    const matchingAssignment = auth.user.assignments.find(
      (a) => a.scopeType === scopeType && a.scopeId === scopeId
    );
    let updatedUser = auth.user;
    if (matchingAssignment) {
      db.prepare('UPDATE user_sessions SET active_assignment_id = ? WHERE id = ?').run(
        matchingAssignment.id,
        auth.sessionId
      );
      updatedUser = loadUserProfile(auth.user.id, matchingAssignment.id)!;
    }

    let landingRoute = '/platform/dashboard';
    if (scopeType === 'enterprise') landingRoute = `/enterprise/${scopeId}/dashboard`;
    else if (scopeType === 'brand') landingRoute = `/brand/${scopeId}/dashboard`;
    else if (scopeType === 'listing') landingRoute = `/listing/${scopeId}/dashboard`;
    else if (scopeType === 'branch') {
      const br = db.prepare('SELECT enterprise_id FROM branches WHERE id = ?').get(scopeId) as any;
      landingRoute = br ? `/enterprise/${br.enterprise_id}/branches/${scopeId}` : '/platform/dashboard';
    }

    res.json({
      user: updatedUser,
      activeAssignment: updatedUser.primaryAssignment,
      landingRoute,
    });
  });

  apiRouter.get('/role-assignments/assignable-scopes', requireAuth, requirePermission('user.assign_role'), (req, res) => {
    const auth = req.auth!;
    const entIds = auth.user.assignments
      .filter((a) => a.scopeType === 'enterprise' && a.enterpriseId)
      .map((a) => a.enterpriseId!);
    const brandIds = auth.user.assignments
      .filter((a) => a.scopeType === 'brand' && a.brandId)
      .map((a) => a.brandId!);

    const enterprises = auth.isSuperAdmin
      ? db.prepare(`SELECT id, display_name as name, head_office_name, type FROM enterprises WHERE status != 'archived' ORDER BY display_name ASC`).all()
      : entIds.length
      ? db
          .prepare(
            `SELECT id, display_name as name, head_office_name, type FROM enterprises
             WHERE id IN (${entIds.map(() => '?').join(',')}) AND status != 'archived' ORDER BY display_name ASC`
          )
          .all(...entIds)
      : [];

    const brands = auth.isSuperAdmin
      ? db
          .prepare(
            `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name
             FROM brands b JOIN enterprises e ON e.id = b.enterprise_id
             WHERE b.status != 'archived' ORDER BY b.name ASC`
          )
          .all()
      : entIds.length || brandIds.length
      ? db
          .prepare(
            `SELECT b.id, b.name, b.category, b.enterprise_id, e.display_name as enterprise_name
             FROM brands b JOIN enterprises e ON e.id = b.enterprise_id
             WHERE b.status != 'archived' AND (${[
               ...(entIds.length ? [`b.enterprise_id IN (${entIds.map(() => '?').join(',')})`] : []),
               ...(brandIds.length ? [`b.id IN (${brandIds.map(() => '?').join(',')})`] : []),
             ].join(' OR ')}) ORDER BY b.name ASC`
          )
          .all(...entIds, ...brandIds)
      : [];

    const branches = auth.isSuperAdmin
      ? db
          .prepare(
            `SELECT br.id, br.name, br.city, br.enterprise_id, e.display_name as enterprise_name
             FROM branches br JOIN enterprises e ON e.id = br.enterprise_id
             WHERE br.status != 'archived' ORDER BY br.name ASC`
          )
          .all()
      : entIds.length
      ? db
          .prepare(
            `SELECT br.id, br.name, br.city, br.enterprise_id, e.display_name as enterprise_name
             FROM branches br JOIN enterprises e ON e.id = br.enterprise_id
             WHERE br.enterprise_id IN (${entIds.map(() => '?').join(',')}) AND br.status != 'archived'
             ORDER BY br.name ASC`
          )
          .all(...entIds)
      : [];

    const listings = auth.isSuperAdmin
      ? db
          .prepare(
            `SELECT l.id, l.name, l.category, l.enterprise_id, l.brand_id, b.name as brand_name, e.display_name as enterprise_name
             FROM listings l
             LEFT JOIN brands b ON b.id = l.brand_id
             LEFT JOIN enterprises e ON e.id = l.enterprise_id
             WHERE l.owner_type = 'owned' AND l.status != 'archived' ORDER BY l.name ASC`
          )
          .all()
      : entIds.length || brandIds.length
      ? db
          .prepare(
            `SELECT l.id, l.name, l.category, l.enterprise_id, l.brand_id, b.name as brand_name, e.display_name as enterprise_name
             FROM listings l
             LEFT JOIN brands b ON b.id = l.brand_id
             LEFT JOIN enterprises e ON e.id = l.enterprise_id
             WHERE l.owner_type = 'owned' AND l.status != 'archived' AND (${[
               ...(entIds.length ? [`l.enterprise_id IN (${entIds.map(() => '?').join(',')})`] : []),
               ...(brandIds.length ? [`l.brand_id IN (${brandIds.map(() => '?').join(',')})`] : []),
             ].join(' OR ')}) ORDER BY l.name ASC`
          )
          .all(...entIds, ...brandIds)
      : [];

    res.json({ enterprises, brands, branches, listings });
  });

  // ============================================================
  // 6. FULL PLATFORM OPERATIONAL ATTENTION QUEUE
  // ============================================================

  apiRouter.get('/platform/operational-attention', requireAuth, requirePermission('audit_log.view'), (_req, res) => {
    const items: Array<{
      id: string;
      category:
        | 'suspension'
        | 'capacity'
        | 'billing'
        | 'unassigned'
        | 'design_approval'
        | 'linking_request'
        | 'invitation'
        | 'venue_branch';
      severity: 'critical' | 'warning' | 'info';
      title: string;
      description: string;
      enterpriseId: string | null;
      enterpriseName: string | null;
      enterpriseType: 'holding_group' | 'single_enterprise' | null;
      status: string;
      actionLabel: string;
      actionRoute: string;
      createdAt: string;
    }> = [];

    // 1. Suspended enterprises
    const suspendedEnts = db
      .prepare(`SELECT id, display_name, type, suspension_reason, updated_at FROM enterprises WHERE status = 'suspended' ORDER BY updated_at DESC`)
      .all() as any[];
    for (const e of suspendedEnts) {
      items.push({
        id: `att-susp-${e.id}`,
        category: 'suspension',
        severity: 'critical',
        title: `${e.display_name} — Enterprise Suspended`,
        description: e.suspension_reason || 'Compliance or administrative suspension requires Super Admin review.',
        enterpriseId: e.id,
        enterpriseName: e.display_name,
        enterpriseType: e.type,
        status: 'suspended',
        actionLabel: 'Review enterprise',
        actionRoute: `/platform/enterprises/${e.id}`,
        createdAt: e.updated_at || new Date().toISOString(),
      });
    }

    // 2. Capacity ceiling alerts (>= 75% used)
    const activeEnts = db.prepare(`SELECT * FROM enterprises WHERE status = 'active'`).all() as any[];
    for (const e of activeEnts) {
      const brandsUsed = (db.prepare(`SELECT COUNT(*) as c FROM brands WHERE enterprise_id = ? AND status != 'archived'`).get(e.id) as any).c;
      const branchesUsed = (db.prepare(`SELECT COUNT(*) as c FROM branches WHERE enterprise_id = ? AND status != 'archived'`).get(e.id) as any).c;
      const used = e.type === 'holding_group' ? brandsUsed : branchesUsed;
      const max = e.type === 'holding_group' ? e.max_brands : e.max_branches;
      const unit = e.type === 'holding_group' ? 'brands' : 'branches';
      if (max > 0 && used / max >= 0.75) {
        const atLimit = used >= max;
        items.push({
          id: `att-cap-${e.id}`,
          category: 'capacity',
          severity: atLimit ? 'critical' : 'warning',
          title: `${e.display_name} — ${atLimit ? 'Capacity Limit Reached' : 'Approaching Capacity Ceiling'}`,
          description: `${used} of ${max} ${unit} used. ${atLimit ? 'New creations are blocked by policy.' : 'Consider upgrading plan capacity.'}`,
          enterpriseId: e.id,
          enterpriseName: e.display_name,
          enterpriseType: e.type,
          status: atLimit ? 'at_limit' : 'warning',
          actionLabel: 'Manage capacity',
          actionRoute: `/platform/enterprises/${e.id}`,
          createdAt: e.updated_at || e.created_at,
        });
      }
    }

    // 3. Subscription & billing issues
    const subIssues = db
      .prepare(
        `SELECT s.*, e.display_name, e.type as enterprise_type, p.name as plan_name
         FROM subscriptions s
         JOIN enterprises e ON e.id = s.enterprise_id
         JOIN subscription_plans p ON p.id = s.plan_id
         WHERE s.status != 'active'
         ORDER BY s.renewal_date ASC`
      )
      .all() as any[];
    for (const s of subIssues) {
      items.push({
        id: `att-bill-${s.id}`,
        category: 'billing',
        severity: s.status === 'past_due' || s.status === 'suspended' ? 'critical' : 'warning',
        title: `${s.display_name} — Subscription ${s.status.replace(/_/g, ' ')}`,
        description: `${s.plan_name} plan · Renewal date ${s.renewal_date}`,
        enterpriseId: s.enterprise_id,
        enterpriseName: s.display_name,
        enterpriseType: s.enterprise_type,
        status: s.status,
        actionLabel: 'View billing',
        actionRoute: '/platform/subscriptions',
        createdAt: s.updated_at || s.renewal_date,
      });
    }

    // 4. Unassigned enterprises, brands, branches (excluding cleared/dismissed items)
    const dismissedKeys = new Set(
      (db.prepare('SELECT scope_type, scope_id FROM unassigned_dismissals').all() as Array<{ scope_type: string; scope_id: string }>).map(
        (r) => `${r.scope_type}:${r.scope_id}`
      )
    );
    const unassignedEnts = db
      .prepare(
        `SELECT e.id, e.display_name, e.head_office_name, e.type, e.created_at
         FROM enterprises e
         WHERE e.status != 'archived'
           AND NOT EXISTS (
             SELECT 1 FROM role_assignments ra
             WHERE ra.enterprise_id = e.id AND ra.role = 'enterprise_head_office_admin' AND ra.status = 'active'
           )`
      )
      .all() as any[];
    for (const ue of unassignedEnts) {
      if (dismissedKeys.has(`enterprise:${ue.id}`)) continue;
      items.push({
        id: `att-una-ent-${ue.id}`,
        category: 'unassigned',
        severity: 'warning',
        title: `${ue.display_name} — Head Office Admin Unassigned`,
        description: `${ue.head_office_name} has no active Head Office administrator assigned yet.`,
        enterpriseId: ue.id,
        enterpriseName: ue.display_name,
        enterpriseType: ue.type,
        status: 'unassigned',
        actionLabel: 'Assign admin',
        actionRoute: `/platform/enterprises/${ue.id}`,
        createdAt: ue.created_at,
      });
    }

    const unassignedBrands = db
      .prepare(
        `SELECT b.id, b.name, b.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type, b.created_at
         FROM brands b
         JOIN enterprises e ON e.id = b.enterprise_id
         WHERE b.status != 'archived' AND b.assigned_admin_id IS NULL`
      )
      .all() as any[];
    for (const ub of unassignedBrands) {
      if (dismissedKeys.has(`brand:${ub.id}`)) continue;
      items.push({
        id: `att-una-brand-${ub.id}`,
        category: 'unassigned',
        severity: 'warning',
        title: `${ub.name} — Brand Admin Unassigned`,
        description: `Brand under ${ub.enterprise_name} needs an assigned Brand Admin.`,
        enterpriseId: ub.enterprise_id,
        enterpriseName: ub.enterprise_name,
        enterpriseType: ub.enterprise_type,
        status: 'unassigned',
        actionLabel: 'Assign Brand Admin',
        actionRoute: '/platform/administrators',
        createdAt: ub.created_at,
      });
    }

    const unassignedBranches = db
      .prepare(
        `SELECT br.id, br.name, br.city, br.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type, br.created_at
         FROM branches br
         JOIN enterprises e ON e.id = br.enterprise_id
         WHERE br.status != 'archived' AND br.manager_id IS NULL`
      )
      .all() as any[];
    for (const ubr of unassignedBranches) {
      if (dismissedKeys.has(`branch:${ubr.id}`)) continue;
      items.push({
        id: `att-una-branch-${ubr.id}`,
        category: 'unassigned',
        severity: 'info',
        title: `${ubr.name} (${ubr.city}) — Branch Manager Unassigned`,
        description: `Branch under ${ubr.enterprise_name} has no manager assigned.`,
        enterpriseId: ubr.enterprise_id,
        enterpriseName: ubr.enterprise_name,
        enterpriseType: ubr.enterprise_type,
        status: 'unassigned',
        actionLabel: 'Assign manager',
        actionRoute: `/enterprise/${ubr.enterprise_id}/branches/${ubr.id}`,
        createdAt: ubr.created_at,
      });
    }

    // 5. Pending brand design approvals
    const pendingDesigns = db
      .prepare(
        `SELECT bd.*, b.name as brand_name, e.display_name as enterprise_name, e.type as enterprise_type
         FROM brand_designs bd
         JOIN brands b ON b.id = bd.brand_id
         JOIN enterprises e ON e.id = bd.enterprise_id
         WHERE bd.status = 'pending_approval'
         ORDER BY bd.submitted_at DESC`
      )
      .all() as any[];
    for (const d of pendingDesigns) {
      items.push({
        id: `att-des-${d.id}`,
        category: 'design_approval',
        severity: 'info',
        title: `${d.brand_name} — Customer Design v${d.version || 1} Pending Approval`,
        description: `Submitted by ${d.submitted_by_name || 'Head Office'} (${d.template_name}). Awaiting Super Admin accept/decline decision.`,
        enterpriseId: d.enterprise_id,
        enterpriseName: d.enterprise_name,
        enterpriseType: d.enterprise_type,
        status: 'pending_approval',
        actionLabel: 'Review design',
        actionRoute: '/platform/brand-designs',
        createdAt: d.submitted_at || d.updated_at,
      });
    }

    // 6. Pending partner linking requests
    const pendingLinks = db
      .prepare(
        `SELECT lr.*, l.name as listing_name, b.name as brand_name, e.display_name as enterprise_name, e.type as enterprise_type
         FROM linking_requests lr
         JOIN listings l ON l.id = lr.listing_id
         JOIN brands b ON b.id = lr.target_brand_id
         JOIN enterprises e ON e.id = lr.target_enterprise_id
         WHERE lr.status = 'pending'
         ORDER BY lr.created_at DESC`
      )
      .all() as any[];
    for (const lr of pendingLinks) {
      items.push({
        id: `att-lnk-${lr.id}`,
        category: 'linking_request',
        severity: 'info',
        title: `${lr.listing_name} → ${lr.brand_name} Linking Request`,
        description: `Independent partner request (${lr.requested_relationship}) under ${lr.enterprise_name} awaiting review.`,
        enterpriseId: lr.target_enterprise_id,
        enterpriseName: lr.enterprise_name,
        enterpriseType: lr.enterprise_type,
        status: 'pending',
        actionLabel: 'Inspect linking request',
        actionRoute: '/platform/linking-requests',
        createdAt: lr.created_at,
      });
    }

    // 7. Pending administrator invitations
    const pendingUsers = db
      .prepare(`SELECT id, full_name, email, job_title, created_at FROM users WHERE invitation_status = 'pending' ORDER BY created_at DESC`)
      .all() as any[];
    for (const u of pendingUsers) {
      const asg = db
        .prepare(
          `SELECT ra.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type
           FROM role_assignments ra
           LEFT JOIN enterprises e ON e.id = ra.enterprise_id
           WHERE ra.user_id = ? AND ra.status = 'active' LIMIT 1`
        )
        .get(u.id) as any;
      items.push({
        id: `att-inv-${u.id}`,
        category: 'invitation',
        severity: 'info',
        title: `${u.full_name} — Pending First-Login Activation`,
        description: `${u.email}${u.job_title ? ` · ${u.job_title}` : ''} has not completed onboarding yet.`,
        enterpriseId: asg?.enterprise_id || null,
        enterpriseName: asg?.enterprise_name || 'Platform',
        enterpriseType: asg?.enterprise_type || null,
        status: 'pending',
        actionLabel: 'Manage invitations',
        actionRoute: '/platform/administrators',
        createdAt: u.created_at,
      });
    }

    // 8. Suspended branches & listings
    const suspendedBranches = db
      .prepare(
        `SELECT br.id, br.name, br.city, br.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type, br.updated_at
         FROM branches br JOIN enterprises e ON e.id = br.enterprise_id
         WHERE br.status = 'suspended'`
      )
      .all() as any[];
    for (const sb of suspendedBranches) {
      items.push({
        id: `att-sbr-${sb.id}`,
        category: 'venue_branch',
        severity: 'warning',
        title: `${sb.name} (${sb.city}) — Branch Suspended`,
        description: `Operational branch under ${sb.enterprise_name} is currently suspended.`,
        enterpriseId: sb.enterprise_id,
        enterpriseName: sb.enterprise_name,
        enterpriseType: sb.enterprise_type,
        status: 'suspended',
        actionLabel: 'Inspect branch',
        actionRoute: `/enterprise/${sb.enterprise_id}/branches/${sb.id}`,
        createdAt: sb.updated_at,
      });
    }

    const suspendedListings = db
      .prepare(
        `SELECT l.id, l.name, l.category, l.enterprise_id, e.display_name as enterprise_name, e.type as enterprise_type, l.updated_at
         FROM listings l LEFT JOIN enterprises e ON e.id = l.enterprise_id
         WHERE l.status = 'suspended'`
      )
      .all() as any[];
    for (const sl of suspendedListings) {
      items.push({
        id: `att-sls-${sl.id}`,
        category: 'venue_branch',
        severity: 'warning',
        title: `${sl.name} — Venue / Listing Suspended`,
        description: `${sl.category} listing${sl.enterprise_name ? ` under ${sl.enterprise_name}` : ''} is currently suspended.`,
        enterpriseId: sl.enterprise_id || null,
        enterpriseName: sl.enterprise_name || 'Independent Venue',
        enterpriseType: sl.enterprise_type || null,
        status: 'suspended',
        actionLabel: 'View listings',
        actionRoute: '/platform/linking-requests',
        createdAt: sl.updated_at,
      });
    }

    const severityRank: Record<string, number> = { critical: 0, warning: 1, info: 2 };
    items.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    res.json({
      items,
      totalCount: items.length,
      summary: {
        critical: items.filter((i) => i.severity === 'critical').length,
        warning: items.filter((i) => i.severity === 'warning').length,
        info: items.filter((i) => i.severity === 'info').length,
      },
      lastUpdatedAt: new Date().toISOString(),
    });
  });

  // ============================================================
  // 7. BRANCH FACILITY BRANDS (HEAD OFFICE CONTROLLED SWITCH)
  // ============================================================

  apiRouter.get('/branches/:branchId/brands', requireAuth, (req, res) => {
    const { branchId } = req.params;
    if (!canAccessBranch(req.auth!, branchId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as any;
    if (!branch) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    const rows = db
      .prepare(`SELECT * FROM brands WHERE branch_id = ? AND status != 'archived' ORDER BY created_at DESC`)
      .all(branchId) as any[];
    const brands = rows.map((b) => {
      const ind = b.industry_id ? (db.prepare('SELECT name FROM industries WHERE id = ?').get(b.industry_id) as any) : null;
      const mgr = b.assigned_admin_id
        ? (db.prepare('SELECT full_name FROM users WHERE id = ?').get(b.assigned_admin_id) as any)
        : null;
      const pub = db.prepare('SELECT status FROM brand_public_listings WHERE brand_id = ?').get(b.id) as any;
      return {
        id: b.id,
        enterpriseId: b.enterprise_id,
        branchId: b.branch_id,
        branchName: branch.name,
        name: b.name,
        category: b.category,
        industryId: b.industry_id,
        industryName: ind?.name || b.category,
        description: b.description,
        website: b.website,
        contactEmail: b.contact_email,
        contactPhone: b.contact_phone,
        status: b.status,
        assignedAdminId: b.assigned_admin_id,
        assignedAdminName: mgr?.full_name || null,
        hasPublicListing: Boolean(pub),
        publicListingStatus: pub?.status || null,
        createdAt: b.created_at,
        updatedAt: b.updated_at,
      };
    });
    res.json({
      allowBrandCreation: Boolean(branch.allow_brand_creation),
      brands,
    });
  });

  /**
   * Allows a Branch Manager (when Head Office has enabled `allow_brand_creation` on the branch)
   * or Head Office / Super Admin to create a sub-brand inside the branch facility.
   */
  apiRouter.post('/branches/:branchId/brands', requireAuth, (req, res) => {
    const auth = req.auth!;
    const { branchId } = req.params;
    if (!canAccessBranch(auth, branchId)) {
      res.status(403).json({ error: 'Access denied to this branch.' });
      return;
    }
    const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as any;
    if (!branch) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    const isHoOrSa = isHeadOfficeOrSuperAdmin(req, branch.enterprise_id);
    if (!isHoOrSa && !branch.allow_brand_creation) {
      res.status(403).json({
        error: 'Branch facility brand creation is disabled. Ask Headquarters to turn on the facility brand switch for this branch.',
      });
      return;
    }

    const parsed = z
      .object({
        name: z.string().min(2),
        category: z.string().min(2),
        industryId: z.string().optional(),
        description: z.string().optional().default(''),
        website: z.string().optional().default(''),
        contactEmail: z.string().email().optional(),
        contactPhone: z.string().optional().default(''),
        assignSelfAsManager: z.boolean().optional().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Brand name and category are required.' });
      return;
    }

    const ent = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(branch.enterprise_id) as any;
    const d = parsed.data;
    const resolvedIndustryId = d.industryId || ent?.primary_industry_id || 'ind-hosp';
    const now = new Date().toISOString();
    const brandId = `brand-${crypto.randomBytes(4).toString('hex')}`;
    const assignCreator = !isHoOrSa || d.assignSelfAsManager;

    db.transaction(() => {
      db.prepare(
        `INSERT INTO brands (
          id, enterprise_id, branch_id, name, category, industry_id, description,
          website, contact_email, contact_phone, status, assigned_admin_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      ).run(
        brandId,
        branch.enterprise_id,
        branchId,
        d.name.trim(),
        d.category.trim(),
        resolvedIndustryId,
        d.description || '',
        d.website || '',
        d.contactEmail || branch.contact_email,
        d.contactPhone || branch.contact_phone,
        assignCreator ? auth.user.id : null,
        now,
        now
      );

      // Grant the creating Branch Manager direct brand management access so it appears in their workspace switcher
      if (!isHoOrSa) {
        db.prepare(
          `INSERT INTO role_assignments (
            id, user_id, role, scope_type, scope_id, scope_name,
            enterprise_id, brand_id, listing_id, branch_id, permissions_json, status, created_at
          ) VALUES (?, ?, 'brand_admin', 'brand', ?, ?, ?, ?, NULL, ?, ?, 'active', ?)`
        ).run(
          `asg-${crypto.randomBytes(4).toString('hex')}`,
          auth.user.id,
          brandId,
          `${d.name.trim()} (${branch.name})`,
          branch.enterprise_id,
          brandId,
          branchId,
          JSON.stringify(ROLE_DEFAULT_PERMISSIONS.brand_admin),
          now
        );
      }
    })();

    recordAuditLog({
      actorId: auth.user.id,
      actorName: auth.user.fullName,
      actorRole: auth.user.primaryAssignment?.role || 'branch_manager',
      action: 'branch.brand_create',
      resource: 'Brand',
      resourceId: brandId,
      enterpriseId: branch.enterprise_id,
      enterpriseName: ent?.display_name,
      after: { name: d.name.trim(), branchId, branchName: branch.name },
      ipAddress: getClientIp(req),
    });
    recordActivityLog({
      scopeType: 'enterprise',
      scopeId: branch.enterprise_id,
      enterpriseId: branch.enterprise_id,
      brandId,
      actorName: auth.user.fullName,
      activity: `Added facility brand "${d.name.trim()}" inside ${branch.name}`,
      affectedResource: d.name.trim(),
    });

    const createdRow = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
    res.status(201).json({
      brand: {
        id: createdRow.id,
        enterpriseId: createdRow.enterprise_id,
        branchId: createdRow.branch_id,
        branchName: branch.name,
        name: createdRow.name,
        category: createdRow.category,
        industryId: createdRow.industry_id,
        description: createdRow.description,
        website: createdRow.website,
        contactEmail: createdRow.contact_email,
        contactPhone: createdRow.contact_phone,
        status: createdRow.status,
        assignedAdminId: createdRow.assigned_admin_id,
        createdAt: createdRow.created_at,
        updatedAt: createdRow.updated_at,
      },
    });
  });
}

