export const roles = ['admin', 'project_manager', 'qa_lead', 'tester', 'developer', 'client'] as const;
export type Role = (typeof roles)[number];

/**
 * The one place that decides who can do what.
 * A route asks for a permission. Every role that is not listed gets "403 Forbidden".
 */
export const permissions = {
  'project:open': ['project_manager', 'qa_lead', 'tester', 'developer', 'client'], // only projects the person is a member of
  'team:see': ['project_manager', 'qa_lead', 'tester', 'developer'],               // all bugs, tests and releases of the project
  'bug:report': ['project_manager', 'qa_lead', 'tester', 'developer', 'client'],
  'bug:sort': ['project_manager', 'qa_lead'],       // confirm, refuse, set priority, give it to a developer
  'bug:drop': ['project_manager'],                  // decide not to fix
  'bug:fix': ['developer'],
  'bug:check': ['tester', 'qa_lead'],               // is it really fixed?
  'case:write': ['tester', 'qa_lead'],
  'case:approve': ['qa_lead'],
  'need:write': ['project_manager', 'qa_lead'],     // requirements
  'run:manage': ['qa_lead'],                        // start and close test runs, bring in automated results
  'run:test': ['tester', 'qa_lead'],
  'release:manage': ['project_manager'],
  'report:see': ['project_manager', 'qa_lead'],
  'progress:see': ['client', 'project_manager'],    // a simple summary, without the inside talk
  'people:manage': ['admin'],
  'project:manage': ['admin'],
  'history:see': ['admin'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;
export const can = (role: Role, permission: Permission) => (permissions[permission] as readonly Role[]).includes(role);
export const permissionsOf = (role: Role) => (Object.keys(permissions) as Permission[]).filter((p) => can(role, p));
