/**
 * BizMind AI — Shared Client-Side TypeScript Definitions
 * Used across the Shopkeeper PWA (public/) and Isolated Admin Console (admin/).
 */

export type UserRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'STOCK_KEEPER' | 'SUPER_ADMIN';
export type AppLang = 'bn' | 'en';
export type PlanTier = 'FREE' | 'PREMIUM';

export interface ShopSession {
  role: UserRole;
  plan: PlanTier;
  isDemo: boolean;
  name: string;
  shopId: string;
  token?: string | null;
}

export interface ProductItem {
  id: string;
  sku: string;
  nameBn: string;
  nameEn: string;
  stock: number;
  rop: number;
  price: number;
  cost: number;
  expDays: number;
}

export interface BakiEntry {
  id: string;
  nameBn: string;
  nameEn: string;
  due: number;
  days: number;
  risk: number;
}

export interface ScopedAdminUser {
  id: string;
  name: string;
  role: UserRole;
  shopId: string;
  shopName: string;
  plan: PlanTier;
  status: 'ACTIVE' | 'SUSPENDED' | 'LOCKED';
  maskedEmail: string;
  maskedPhone: string;
  lastLoginAt: string;
}

declare global {
  interface Window {
    Chart?: any;
    lang?: AppLang;
    applySessionUser?: (user: Partial<ShopSession> & { hasExistingData?: boolean }, token?: string | null) => void;
    syncV20I18n?: (curLang: AppLang) => void;
    __adminReveal?: (uid: string) => void;
    __adminBreakGlass?: (shopId: string) => void;
    __adminReset?: (uid: string) => void;
    __adminSuspend?: (uid: string) => void;
  }
}
