import { seedAdminOps, type AdminOpsSlice } from './admin-ops';
import { seedAdminSystem, type AdminSystemSlice } from './admin-system';
import { seedCore, type CoreState } from './core';
import { seedStore, type StoreSlice } from './store';
import { seedVendor, type VendorSlice } from './vendor';

/** حالة العرض كاملة: المشتركة + ما يخصّ كل قسم */
export type DemoState = CoreState & StoreSlice & VendorSlice & AdminOpsSlice & AdminSystemSlice;

export function seed(): DemoState {
  return { ...seedCore(), ...seedStore(), ...seedVendor(), ...seedAdminOps(), ...seedAdminSystem() };
}

export * from './core';
export { uid } from './catalog';
