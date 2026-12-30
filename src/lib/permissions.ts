export const PERMISSIONS = {
  "dashboard.view": ["Dashboard", "View the dashboard"],
  "costs.view": ["Dashboard", "See costs and profit"],
  "pos.use": ["Orders", "Use the POS and create orders"],
  "orders.view": ["Orders", "View open orders and orders from the last two days"],
  "orders.view_all": ["Orders", "View the full order history"],
  "orders.edit": ["Orders", "Add items and change details on open orders"],
  "orders.void_item": ["Orders", "Remove items from placed orders"],
  "orders.cancel": ["Orders", "Cancel orders"],
  "orders.discount": ["Orders", "Apply discounts up to the set limit"],
  "orders.discount_any": ["Orders", "Apply discounts above the limit"],
  "orders.charge": ["Orders", "Add custom charges"],
  "orders.complete": ["Orders", "Complete orders"],
  "orders.complete_unpaid": ["Orders", "Complete orders that still have a balance"],
  "payments.take": ["Payments", "Take payments"],
  "payments.refund": ["Payments", "Refund payments"],
  "receipts.customer": ["Receipts", "Print customer receipts"],
  "receipts.admin": ["Receipts", "Print admin receipts"],
  "kitchen.view": ["Kitchen", "View the kitchen display"],
  "kitchen.update": ["Kitchen", "Update preparation status"],
  "customers.view": ["Management", "View and edit customers"],
  "menu.manage": ["Management", "Manage the menu and recipes"],
  "menu.availability": ["Management", "Mark items available or sold out"],
  "inventory.view": ["Management", "View stock"],
  "inventory.manage": ["Management", "Add and edit stock items"],
  "inventory.adjust": ["Management", "Correct stock and record wastage"],
  "expenses.manage": ["Management", "Manage expenses"],
  "settings.manage": ["System", "Change settings"],
  "audit.view": ["System", "View the audit and error logs"],
} as const satisfies Record<string, readonly [group: string, label: string]>;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];
export const isPermission = (s: string): s is Permission => s in PERMISSIONS;

/** Actions a manager can approve on the spot by entering their password on the cashier's screen. */
export const APPROVABLE: Permission[] = [
  "orders.void_item", "orders.cancel", "orders.discount", "orders.discount_any", "orders.charge",
  "orders.complete_unpaid", "payments.refund",
];

export const SUPER_ADMIN = "SUPER_ADMIN";
export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: Permission[] }[] = [
  { key: SUPER_ADMIN, name: "Super Admin", description: "Complete access to the system", permissions: ALL_PERMISSIONS },
  {
    key: "MANAGER", name: "Manager", description: "Runs daily restaurant operations",
    permissions: ALL_PERMISSIONS.filter((p) => !["settings.manage", "audit.view"].includes(p)),
  },
  {
    key: "CASHIER", name: "Cashier", description: "Takes orders and payments",
    permissions: ["pos.use", "orders.view", "orders.edit", "orders.discount", "orders.complete", "payments.take",
      "receipts.customer", "menu.availability"],
  },
  { key: "KITCHEN", name: "Kitchen Staff", description: "Prepares orders", permissions: ["kitchen.view", "kitchen.update"] },
];

/** Where each person lands after signing in: the first page they are allowed to open. */
export const HOMES: [Permission, string][] = [
  ["dashboard.view", "/dashboard"], ["pos.use", "/pos"], ["kitchen.view", "/kitchen"],
  ["orders.view", "/orders"], ["inventory.view", "/inventory"], ["menu.manage", "/menu"],
  ["expenses.manage", "/expenses"], ["settings.manage", "/settings"],
];
export const homeFor = (perms: ReadonlySet<string>) => HOMES.find(([p]) => perms.has(p))?.[1] ?? "/no-access";
