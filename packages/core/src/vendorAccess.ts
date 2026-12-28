export const vendorSections = ['offices', 'payments', 'plans', 'tickets', 'beta'] as const;
export type VendorSection = (typeof vendorSections)[number];
export const magRoles = ['magWriter', 'magManager'] as const;
export type MagRole = (typeof magRoles)[number];
export type VendorRole = VendorSection | MagRole | 'all';
export function magAccess(admin: VendorAccess): MagRole | undefined {
  return hasRole(admin, 'all') ? 'magManager' : magRoles.find(r => admin.roles.includes(r));
}
export interface VendorAccess {
  canInvite?: boolean;
  roles: VendorRole[];
}

export function validRoles(roles: VendorRole[]) {
  return (
    Array.isArray(roles) &&
    roles.length > 0 &&
    new Set(roles).size === roles.length &&
    magRoles.filter(r => roles.includes(r)).length <= 1 &&
    roles.every((role) => role === 'all' ? roles.length === 1 : [...vendorSections, ...magRoles].includes(role))
  );
}

export function hasRole(admin: VendorAccess, section: VendorRole) {
  return !!admin.canInvite || admin.roles.includes('all') || admin.roles.includes(section);
}

export function canEditManager(actor: VendorAccess, target: VendorAccess) {
  return !target.canInvite && (!!actor.canInvite || (hasRole(actor, 'all') && !hasRole(target, 'all')));
}
