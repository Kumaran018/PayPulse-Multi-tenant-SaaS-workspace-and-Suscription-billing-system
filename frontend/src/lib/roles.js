export const MANAGEMENT_ROLES = [
  'Owner',
  'Admin',
  'CEO',
  'CTO',
  'CFO',
  'COO',
  'VP of Engineering',
  'Director',
  'Senior Manager',
  'Manager',
  'Engineering Manager',
  'Product Manager',
  'Project Manager',
  'Team Lead',
  'HR Manager',
  'Finance Manager',
  'Operations Manager',
  'Sales Manager',
  'Marketing Lead',
];

export const ROLE_GROUPS = [
  {
    group: 'Executive & Leadership (Management Access)',
    tier: 'Management',
    roles: [
      { value: 'Admin', summary: 'Full task, team & ADMIN_ONLY vault access' },
      { value: 'CEO', summary: 'Executive workspace, team & vault oversight' },
      { value: 'CTO', summary: 'Technical leadership, tasks & ADMIN_ONLY vault' },
      { value: 'CFO', summary: 'Financial leadership, audit & ADMIN_ONLY vault' },
      { value: 'COO', summary: 'Operational leadership, team & vault oversight' },
      { value: 'VP of Engineering', summary: 'Department leadership, tasks & team seats' },
      { value: 'Director', summary: 'Director-level task, team & vault control' },
    ],
  },
  {
    group: 'Management & Leads (Management Access)',
    tier: 'Management',
    roles: [
      { value: 'Senior Manager', summary: 'Manage tasks, team roles & ADMIN_ONLY vault' },
      { value: 'Manager', summary: 'Manage tasks, invite seats & ADMIN_ONLY vault' },
      { value: 'Engineering Manager', summary: 'Manage engineering tasks, seats & vault' },
      { value: 'Product Manager', summary: 'Manage product roadmap tasks & team' },
      { value: 'Project Manager', summary: 'Coordinate deliverables, assignees & tasks' },
      { value: 'Team Lead', summary: 'Create/assign tasks & lead squad' },
      { value: 'HR Manager', summary: 'Invite members, manage roles & HR vault' },
      { value: 'Finance Manager', summary: 'Manage finance workflows & ADMIN_ONLY vault' },
      { value: 'Operations Manager', summary: 'Manage daily ops tasks & team members' },
      { value: 'Sales Manager', summary: 'Manage sales team tasks & invites' },
      { value: 'Marketing Lead', summary: 'Manage campaign tasks & marketing team' },
    ],
  },
  {
    group: 'Engineering & Product (Contributor Access)',
    tier: 'Contributor',
    roles: [
      { value: 'Principal Engineer', summary: 'Update task status & access team vault' },
      { value: 'Senior Developer', summary: 'Update task status & access team vault' },
      { value: 'Developer', summary: 'Update task status & access team vault' },
      { value: 'QA Engineer', summary: 'Update QA task status & test notes' },
      { value: 'DevOps Engineer', summary: 'Update infra task status & team vault' },
      { value: 'UI/UX Designer', summary: 'Update design task status & team notes' },
    ],
  },
  {
    group: 'Finance, HR & Operations (Contributor Access)',
    tier: 'Contributor',
    roles: [
      { value: 'Accountant', summary: 'Update billing/ops task status & team vault' },
      { value: 'Financial Analyst', summary: 'Update financial task status & analytics' },
      { value: 'Data Analyst', summary: 'Update analytics task status & workspace metrics' },
      { value: 'Analyst', summary: 'Update task status & view workspace analytics' },
      { value: 'HR Executive', summary: 'Update HR task status & team vault' },
      { value: 'Operations Associate', summary: 'Update ops task status & notes' },
    ],
  },
  {
    group: 'Sales, Support & Legal (Contributor Access)',
    tier: 'Contributor',
    roles: [
      { value: 'Account Executive', summary: 'Update client task status & team vault' },
      { value: 'Customer Success', summary: 'Update onboarding task status & notes' },
      { value: 'Support Specialist', summary: 'Update support ticket task status' },
      { value: 'Legal Counsel', summary: 'Update compliance task status & team vault' },
    ],
  },
  {
    group: 'General (Contributor Access)',
    tier: 'Contributor',
    roles: [
      { value: 'Member', summary: 'Update task status & access team vault' },
      { value: 'Intern', summary: 'Update assigned task status & view team notes' },
    ],
  },
];

export const ASSIGNABLE_ROLES = ROLE_GROUPS.flatMap((g) =>
  g.roles.map((r) => ({
    value: r.value,
    label: r.value,
    group: g.tier,
    department: g.group,
    summary: r.summary,
  }))
);

export function isManagementRole(role, customRoles = []) {
  if (!role) return false;
  if (MANAGEMENT_ROLES.includes(role)) return true;
  const custom = customRoles.find((r) => r.name === role);
  return custom ? custom.accessLevel === 'Management' : false;
}

export function getRoleBadgeStyle(role, customRoles = []) {
  if (role === 'Owner') {
    return 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border-amber-500/30 dark:border-[#D9F94C]/30';
  }
  const custom = customRoles.find((r) => r.name === role);
  if (custom) {
    if (custom.accessLevel === 'Management') {
      return 'bg-purple-500/15 text-purple-700 dark:text-[#C9C4FF] border-purple-500/30';
    }
    return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30';
  }
  if (role === 'Admin') {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  }
  if (['CEO', 'CTO', 'CFO', 'COO', 'VP of Engineering', 'Director'].includes(role)) {
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
  }
  if (MANAGEMENT_ROLES.includes(role)) {
    return 'bg-purple-500/15 text-purple-700 dark:text-[#C9C4FF] border-purple-500/30';
  }
  if (
    ['Principal Engineer', 'Senior Developer', 'Developer', 'QA Engineer', 'DevOps Engineer', 'UI/UX Designer'].includes(
      role
    )
  ) {
    return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30';
  }
  if (
    ['Accountant', 'Financial Analyst', 'Data Analyst', 'Analyst', 'HR Executive', 'Operations Associate'].includes(
      role
    )
  ) {
    return 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30';
  }
  if (['Account Executive', 'Customer Success', 'Support Specialist', 'Legal Counsel'].includes(role)) {
    return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  }
  return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30';
}

export function getRoleDescription(role, customRoles = []) {
  if (role === 'Owner') {
    return 'Full workspace control: tasks, team management, private vault, and billing upgrades/downgrades.';
  }
  const custom = customRoles.find((r) => r.name === role);
  if (custom) {
    if (custom.description) return custom.description;
    return custom.accessLevel === 'Management'
      ? 'Custom management role: full workspace task, team, and vault permissions.'
      : 'Custom contributor role: view assigned tasks and update task statuses.';
  }
  const found = ASSIGNABLE_ROLES.find((r) => r.value === role);
  return found ? found.summary : 'Workspace contributor: view assigned tasks and update task statuses.';
}
