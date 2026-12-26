/**
 * BizMind AI — Persistent Neon PostgreSQL User Store (via @prisma/client raw SQL)
 * Auto-creates `bizmind_users` table when DATABASE_URL is configured on Vercel.
 * Falls back gracefully to in-memory sandbox mode if DATABASE_URL is absent.
 */
import type { UserAccount, StaffRole } from './hardened-auth-and-tenant.service';

let prismaClientPromise: Promise<any | null> | null = null;
let tableReady = false;

export function isNeonConfigured(): boolean {
  const url = (process.env.DATABASE_URL || '').trim();
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

async function getPrismaClient(): Promise<any | null> {
  if (!isNeonConfigured()) return null;
  if (!prismaClientPromise) {
    prismaClientPromise = (async () => {
      try {
        const mod = await import('@prisma/client');
        const PrismaClientCtor = (mod as any).PrismaClient;
        if (!PrismaClientCtor) return null;
        return new PrismaClientCtor();
      } catch {
        return null;
      }
    })();
  }
  return prismaClientPromise;
}

async function ensureUsersTable(prisma: any): Promise<void> {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS bizmind_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'OWNER',
      shop_id TEXT NOT NULL,
      shop_name TEXT,
      is_demo BOOLEAN NOT NULL DEFAULT FALSE,
      email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      plan TEXT NOT NULL DEFAULT 'FREE',
      pin_hash TEXT,
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL
    );
  `);
  tableReady = true;
}

export async function persistUserToNeon(user: UserAccount, shopName?: string): Promise<boolean> {
  const prisma = await getPrismaClient();
  if (!prisma) return false;
  try {
    await ensureUsersTable(prisma);
    await prisma.$executeRawUnsafe(
      `INSERT INTO bizmind_users (
        id, name, email, phone, password_hash, role, shop_id, shop_name,
        is_demo, email_verified, status, plan, pin_hash, created_at, last_login_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT (email) DO UPDATE SET
        name = EXCLUDED.name,
        password_hash = EXCLUDED.password_hash,
        last_login_at = EXCLUDED.last_login_at`,
      user.id,
      user.name,
      user.email.toLowerCase(),
      user.phone || null,
      user.passwordHash,
      user.role,
      user.shopId,
      shopName || null,
      Boolean(user.isDemo),
      Boolean(user.emailVerified),
      user.status,
      user.plan,
      user.pinHash || null,
      user.createdAt,
      user.lastLoginAt
    );
    return true;
  } catch {
    return false;
  }
}

export async function findUserInNeonByEmail(
  rawEmail: string
): Promise<{ user: UserAccount; shopName?: string } | null> {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return null;
  const prisma = await getPrismaClient();
  if (!prisma) return null;
  try {
    await ensureUsersTable(prisma);
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT id, name, email, phone, password_hash, role, shop_id, shop_name,
              is_demo, email_verified, status, plan, pin_hash, created_at, last_login_at
       FROM bizmind_users WHERE LOWER(email) = $1 LIMIT 1`,
      email
    );
    const r = rows?.[0];
    if (!r) return null;
    const user: UserAccount = {
      id: String(r.id),
      name: String(r.name),
      email: String(r.email).toLowerCase(),
      phone: r.phone ? String(r.phone) : undefined,
      passwordHash: String(r.password_hash),
      role: String(r.role) as StaffRole,
      shopId: String(r.shop_id),
      isDemo: Boolean(r.is_demo),
      emailVerified: Boolean(r.email_verified),
      status: (r.status || 'ACTIVE') as UserAccount['status'],
      plan: (r.plan === 'PREMIUM' ? 'PREMIUM' : 'FREE'),
      pinHash: r.pin_hash ? String(r.pin_hash) : undefined,
      createdAt: String(r.created_at),
      lastLoginAt: String(r.last_login_at),
    };
    return { user, shopName: r.shop_name ? String(r.shop_name) : undefined };
  } catch {
    return null;
  }
}

let invitesTableReady = false;

async function ensureInvitesTable(prisma: any): Promise<void> {
  if (invitesTableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS bizmind_staff_invites (
      token TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      used BOOLEAN NOT NULL DEFAULT FALSE
    );
  `);
  invitesTableReady = true;
}

export async function persistInviteToNeon(inv: {
  token: string; shopId: string; email: string; role: string; invitedBy: string; expiresAt: number; used: boolean;
}): Promise<boolean> {
  const prisma = await getPrismaClient();
  if (!prisma) return false;
  try {
    await ensureInvitesTable(prisma);
    await prisma.$executeRawUnsafe(
      `INSERT INTO bizmind_staff_invites (token, shop_id, email, role, invited_by, expires_at, used)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (token) DO UPDATE SET used = EXCLUDED.used`,
      inv.token, inv.shopId, inv.email.toLowerCase(), inv.role, inv.invitedBy, inv.expiresAt, Boolean(inv.used)
    );
    return true;
  } catch {
    return false;
  }
}

export async function findInviteInNeon(token: string): Promise<{
  token: string; shopId: string; email: string; role: 'MANAGER' | 'CASHIER' | 'STOCK_KEEPER'; invitedBy: string; expiresAt: number; used: boolean;
} | null> {
  const t = String(token || '').trim();
  if (!t) return null;
  const prisma = await getPrismaClient();
  if (!prisma) return null;
  try {
    await ensureInvitesTable(prisma);
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT token, shop_id, email, role, invited_by, expires_at, used FROM bizmind_staff_invites WHERE token = $1 LIMIT 1`,
      t
    );
    const r = rows?.[0];
    if (!r) return null;
    return {
      token: String(r.token),
      shopId: String(r.shop_id),
      email: String(r.email).toLowerCase(),
      role: String(r.role) as 'MANAGER' | 'CASHIER' | 'STOCK_KEEPER',
      invitedBy: String(r.invited_by),
      expiresAt: Number(r.expires_at),
      used: Boolean(r.used),
    };
  } catch {
    return null;
  }
}

export async function markInviteUsedInNeon(token: string): Promise<void> {
  const prisma = await getPrismaClient();
  if (!prisma) return;
  try {
    await ensureInvitesTable(prisma);
    await prisma.$executeRawUnsafe(`UPDATE bizmind_staff_invites SET used = TRUE WHERE token = $1`, token);
  } catch {}
}
