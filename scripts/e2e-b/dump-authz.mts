// Dumps the admin permission tables to JSON (run with the admin repo's tsx): roles, POLICY actions per method, read
// modules, storeless list, and the rpc route's step-up lists (parsed from the route source so they cannot drift).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const adminDir = process.env.E2E_ADMIN_DIR!;
const out = process.argv[2]!;
const load = (p: string) => import(pathToFileURL(path.join(adminDir, p)).href);

const authz = await load('src/data/authz.ts');
const roles = await load('src/config/roles.ts');
const service = await load('src/server/service.ts');

const route = readFileSync(path.join(adminDir, 'src/app/api/admin/rpc/route.ts'), 'utf8');
const listOf = (name: string): string[] => {
  const m = new RegExp(`const ${name}[^=]*= \\[([^\\]]*)\\]`).exec(route);
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
};

const policy: Record<string, string> = {};
for (const [method, rule] of Object.entries(authz.POLICY as Record<string, [number, unknown]>)) {
  const a = rule[1];
  // Argument-dependent actions are probed with no arguments, which is what the matrix sends.
  policy[method] = typeof a === 'function' ? (a as (args: unknown[]) => string)([]) : (a as string);
}
const data = {
  methods: Object.keys(service.rawApi),
  roles: Object.fromEntries(Object.entries(roles.ROLES as Record<string, { label: string; modules: string[]; actions: string[]; summary: string }>).map(([id, r]) => [id, { label: r.label, modules: r.modules, actions: r.actions, summary: r.summary }])),
  policy,
  policyActorIndex: Object.fromEntries(Object.entries(authz.POLICY as Record<string, [number, unknown]>).map(([m, r]) => [m, r[0]])),
  open: authz.OPEN_METHODS,
  readModules: authz.READ_MODULES,
  readRoleDeny: authz.READ_ROLE_DENY ?? {},
  notFromBrowser: authz.NOT_FROM_BROWSER,
  vendorApp: authz.VENDOR_APP_METHODS,
  stepUpActions: listOf('STEP_UP_ACTIONS'),
  stepUpMethods: listOf('STEP_UP_METHODS'),
};
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data, null, 2));
console.log(`methods ${data.methods.length}, roles ${Object.keys(data.roles).length}, stepUpActions ${data.stepUpActions.length}, stepUpMethods ${data.stepUpMethods.length}`);
