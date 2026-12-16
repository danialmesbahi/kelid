export const vendorSections = ['offices', 'payments', 'plans', 'tickets', 'beta'] as const;
export type VendorSection = (typeof vendorSections)[number];
export type VendorRole = VendorSection | 'all';
export interface VendorAccess {
  canInvite?: boolean;
  roles: VendorRole[];
}

export function validRoles(roles: VendorRole[]) {
  return (
    Array.isArray(roles) &&
    roles.length > 0 &&
    new Set(roles).size === roles.length &&
    roles.every((role) => (role === 'all' ? roles.length === 1 : vendorSections.includes(role)))
  );
}

export function hasRole(admin: VendorAccess, section: VendorRole) {
  return !!admin.canInvite || admin.roles.includes('all') || admin.roles.includes(section);
}

export function canEditManager(actor: VendorAccess, target: VendorAccess) {
  return !target.canInvite && (!!actor.canInvite || (hasRole(actor, 'all') && !hasRole(target, 'all')));
}
