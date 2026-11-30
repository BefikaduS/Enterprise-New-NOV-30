import crypto from 'node:crypto';
import type { PermissionCode, RoleType } from '../src/types/domain.ts';

const COMMON_PASSWORDS = new Set([
  'password1234',
  '123456789012',
  'qwertyuiop12',
  'administrator',
  'welcome12345',
  'enterprise123',
  'letmein123456',
  'changeme12345',
  'admin12345678',
]);

export function hashSecret(plaintext: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plaintext, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plaintext: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(plaintext, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateTemporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  const segment = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `MRD-${segment(4)}-${segment(4)}-${segment(4)}`;
}

export function validatePermanentPassword(password: string): string | null {
  if (password.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return 'This password appears in common password lists. Choose a unique passphrase.';
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumberOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  if (!hasLetter || !hasNumberOrSymbol) {
    return 'Include both letters and at least one number or symbol.';
  }
  return null;
}

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleType, PermissionCode[]> = {
  super_admin: [
    'enterprise.create',
    'enterprise.view',
    'enterprise.update',
    'enterprise.suspend',
    'enterprise.archive',
    'enterprise.restore',
    'brand.create',
    'brand.view',
    'brand.update',
    'brand.activate',
    'brand.archive',
    'listing.create',
    'listing.view',
    'listing.update',
    'listing.suspend',
    'listing.archive',
    'linking_request.review',
    'linking_request.approve',
    'linking_request.unlink',
    'branch.create',
    'branch.view',
    'branch.update',
    'branch.set_headquarters',
    'branch.suspend',
    'branch.archive',
    'document.view',
    'document.upload',
    'document.archive',
    'subscription.view',
    'subscription.manage',
    'industry.view',
    'industry.manage',
    'report.view',
    'report.export',
    'user.view',
    'user.invite',
    'user.assign_role',
    'user.suspend',
    'user.revoke',
    'audit_log.view',
    'activity_log.view',
    'platform.settings',
  ],
  enterprise_head_office_admin: [
    'enterprise.view',
    'enterprise.update',
    'brand.create',
    'brand.view',
    'brand.update',
    'brand.activate',
    'brand.archive',
    'listing.create',
    'listing.view',
    'listing.update',
    'listing.suspend',
    'listing.archive',
    'linking_request.review',
    'linking_request.approve',
    'linking_request.unlink',
    'branch.create',
    'branch.view',
    'branch.update',
    'branch.set_headquarters',
    'branch.suspend',
    'branch.archive',
    'document.view',
    'document.upload',
    'document.archive',
    'subscription.view',
    'report.view',
    'report.export',
    'user.view',
    'user.invite',
    'user.assign_role',
    'user.revoke',
    'activity_log.view',
  ],
  brand_admin: [
    'brand.view',
    'brand.update',
    'listing.create',
    'listing.view',
    'listing.update',
    'listing.suspend',
    'listing.archive',
    'linking_request.review',
    'linking_request.approve',
    'linking_request.unlink',
    'user.view',
    'user.invite',
    'user.assign_role',
    'user.revoke',
    'report.view',
    'report.export',
    'activity_log.view',
  ],
  listing_manager: [
    'listing.view',
    'listing.update',
    'linking_request.create',
    'menu.create',
    'menu.update',
    'menu.delete',
    'booking.manage',
    'report.view',
    'activity_log.view',
  ],
  branch_manager: [
    'branch.view',
    'branch.update',
    'report.view',
    'activity_log.view',
  ],
};

export const ALLOWED_UPLOAD_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.png', '.jpg', '.jpeg']);
export const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
]);

export function validateFileMagicBytes(ext: string, buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.docx' || ext === '.xlsx') {
    // ZIP container signature PK\x03\x04
    return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  }
  return false;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
