import axios, { AxiosInstance } from 'axios';
import type { ApiResponse, PaginatedResponse } from '../types';

// Relative by default so the browser always resolves it against whatever
// origin actually served the page - works through Vite's own dev-server
// proxy (vite.config.ts forwards /api -> the backend) and through a
// production reverse proxy forwarding /api on the same domain, with no
// environment variable required. An absolute http://127.0.0.1:3001/api
// fallback here previously made every browser try to connect to ITS OWN
// machine's port 3001, not the server's - broken for every real visitor.
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Include cookies with all requests
});

// Helper function to get CSRF token from cookie
function getCsrfTokenFromCookie(): string | null {
  const cookies = document.cookie.split(';');
  for (const cookie of cookies) {
    const [name, value] = cookie.trim().split('=');
    if (name === 'XSRF-TOKEN') {
      return decodeURIComponent(value);
    }
  }
  return null;
}

apiClient.interceptors.response.use(
  (response) => {
    // Update CSRF token from response header if present
    const newCsrfToken = response.headers['x-csrf-token'];
    if (newCsrfToken) {
      if (import.meta.env.DEV) console.log('CSRF token updated from response');
      // Set new token in cookie via JavaScript
      document.cookie = `XSRF-TOKEN=${encodeURIComponent(newCsrfToken)}; path=/; SameSite=Strict`;
    }
    return response;
  },
  (error) => {
    // Don't auto-redirect on 401 - let the component handle it
    // This allows proper async cleanup before redirect
    if (error.response?.status === 401) {
      if (import.meta.env.DEV) console.log('Session expired, redirecting to login');
      // Only redirect if we're not on the login page already
      if (!window.location.pathname.includes('/login')) {
        localStorage.removeItem('user');
        // Use setTimeout to allow current request to complete
        setTimeout(() => {
          window.location.href = '/login';
        }, 0);
      }
    }
    return Promise.reject(error);
  }
);

// Initialize CSRF token on first POST/PATCH/DELETE request
let csrfInitialized = false;

// Add CSRF token to all requests (from cookie)
apiClient.interceptors.request.use(
  async (config) => {
    const method = config.method?.toLowerCase();
    const isStateChangingRequest = ['post', 'patch', 'delete', 'put'].includes(method || '');

    // Initialize CSRF token by making a GET request if not already done and this is a state-changing request
    if (!csrfInitialized && isStateChangingRequest) {
      try {
        if (import.meta.env.DEV) console.log('Initializing CSRF token...');
        await apiClient.get('/users/me');
        csrfInitialized = true;
        if (import.meta.env.DEV) console.log('CSRF token initialized');
      } catch (error) {
        if (import.meta.env.DEV) console.warn('CSRF token initialization failed');
        csrfInitialized = true;
      }
    }

    const csrfToken = getCsrfTokenFromCookie();
    if (csrfToken) {
      config.headers['X-CSRF-Token'] = csrfToken;
      if (import.meta.env.DEV) console.log('CSRF token added to request');
    } else if (isStateChangingRequest) {
      if (import.meta.env.DEV) console.warn('No CSRF token found for state-changing request');
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Initialize CSRF token when app loads
export async function initializeCsrfToken(): Promise<void> {
  try {
    await apiClient.get('/users/me');
  } catch (error) {
    // Token is still generated even if auth fails
    // No-op
  }
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    apiClient.post<ApiResponse<{ user: any; requiresPasswordChange: boolean }>>('/auth/login', { email, password }),

  logout: () =>
    apiClient.post<ApiResponse<void>>('/auth/logout'),

  // Current user including flattened permissions ("module:action:scope")
  getMe: () =>
    apiClient.get<ApiResponse<any>>('/users/me'),

  // Users list (Admin/Manager only) — used for owner-assignment dropdowns
  // Staff a picker may show: names and emails of the people the signed-in user can see.
  getStaffDirectory: () => apiClient.get<ApiResponse<any[]>>('/users/directory'),
  getUsers: (page = 1, limit = 200) =>
    apiClient.get<ApiResponse<any[]>>('/users', { params: { page, limit } }),

  passwordReset: (email: string) =>
    apiClient.post<ApiResponse<void>>('/auth/password-reset', { email }),

  // Leads
  getLeads: (page = 1, limit = 20, filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/leads', { params: { page, limit, ...filters } }),

  getLead: (id: string) =>
    apiClient.get<ApiResponse<any>>(`/leads/${id}`),

  createLead: (data: any) =>
    apiClient.post<ApiResponse<any>>('/leads', data),

  updateLead: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/leads/${id}`, data),

  deleteLead: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/leads/${id}`),

  updateLeadStatus: (id: string, status: string) =>
    apiClient.patch<ApiResponse<any>>(`/leads/${id}/status`, { status }),

  convertLeadToAccount: (id: string) =>
    apiClient.post<ApiResponse<any>>(`/leads/${id}/convert-to-account`, {}),

  convertLeadToOpportunity: (id: string) =>
    apiClient.post<ApiResponse<any>>(`/leads/${id}/convert-to-opportunity`, {}),

  markLeadLost: (id: string, lostReason: string) =>
    apiClient.patch<ApiResponse<any>>(`/leads/${id}/lost`, { lostReason }),

  assignLead: (id: string, ownerIds: string[]) =>
    apiClient.patch<ApiResponse<any>>(`/leads/${id}/assign`, { ownerIds }),

  // Products
  getProducts: (page = 1, limit = 100) =>
    apiClient.get<PaginatedResponse<any>>('/products', { params: { page, limit } }),

  // Rejection reasons (fixed dropdown list)
  getRejectionReasons: () =>
    apiClient.get<ApiResponse<string[]>>('/opportunities/meta/rejection-reasons'),

  // Accounts
  getAccounts: (page = 1, limit = 20, filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/accounts', { params: { page, limit, ...filters } }),

  getAccount: (id: string) =>
    apiClient.get<ApiResponse<any>>(`/accounts/${id}`),

  createAccount: (data: any) =>
    apiClient.post<ApiResponse<any>>('/accounts', data),

  updateAccount: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/accounts/${id}`, data),

  deleteAccount: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/accounts/${id}`),

  assignAccount: (id: string, ownerIds: string[]) =>
    apiClient.patch<ApiResponse<any>>(`/accounts/${id}/assign`, { ownerIds }),

  getAccountTimeline: (id: string) =>
    apiClient.get<ApiResponse<any>>(`/accounts/${id}/timeline`),

  // Contacts
  getAccountContacts: (accountId: string) =>
    apiClient.get<ApiResponse<any[]>>(`/accounts/${accountId}/contacts`),

  createContact: (accountId: string, data: any) =>
    apiClient.post<ApiResponse<any>>(`/accounts/${accountId}/contacts`, data),

  updateContact: (accountId: string, contactId: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/accounts/${accountId}/contacts/${contactId}`, data),

  deleteContact: (accountId: string, contactId: string) =>
    apiClient.delete<ApiResponse<void>>(`/accounts/${accountId}/contacts/${contactId}`),

  // Opportunities
  getOpportunities: (page = 1, limit = 20, filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/opportunities', { params: { page, limit, ...filters } }),

  getOpportunity: (id: string) =>
    apiClient.get<ApiResponse<any>>(`/opportunities/${id}`),

  createOpportunity: (data: any) =>
    apiClient.post<ApiResponse<any>>('/opportunities', data),

  updateOpportunity: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/opportunities/${id}`, data),

  deleteOpportunity: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/opportunities/${id}`),

  updateOpportunityStage: (id: string, stage: string) =>
    apiClient.patch<ApiResponse<any>>(`/opportunities/${id}/stage`, { stage }),

  // Admin-only: manually correct createdAt / forecastedCloseDate / closedAt
  // to backfill historical or imported opportunities.
  adminUpdateOpportunityDates: (id: string, data: { createdAt?: string; forecastedCloseDate?: string; closedAt?: string | null }) =>
    apiClient.patch<ApiResponse<any>>(`/opportunities/${id}/admin-dates`, data),

  assignOpportunity: (id: string, ownerIds: string[]) =>
    apiClient.patch<ApiResponse<any>>(`/opportunities/${id}/assign`, { ownerIds }),

  assignTicket: (id: string, assigneeIds: string[]) =>
    apiClient.patch<ApiResponse<any>>(`/tickets/${id}/assign`, { assigneeIds }),

  closeOpportunity: (id: string, data: any) =>
    apiClient.post<ApiResponse<any>>(`/opportunities/${id}/close`, data),

  addLineItem: (opportunityId: string, data: any) =>
    apiClient.post<ApiResponse<any>>(`/opportunities/${opportunityId}/line-items`, data),

  updateLineItem: (opportunityId: string, lineItemId: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/opportunities/${opportunityId}/line-items/${lineItemId}`, data),

  // Pipeline
  getPipeline: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/pipeline', { params: filters }),

  getPipelineForecast: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/pipeline/forecast', { params: filters }),

  // Reports & MIS (dollar figures, role-scoped)
  getMIS: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/reports/mis', { params: filters }),

  getConversionTimeline: (filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/reports/conversion-timeline', { params: filters }),

  // Performance: statistics, targets, staff KPIs
  getPerformanceOverview: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/performance/overview', { params: filters }),
  getTargets: () => apiClient.get<ApiResponse<any[]>>('/performance/targets'),
  createTarget: (data: any) => apiClient.post<ApiResponse<any>>('/performance/targets', data),
  updateTarget: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/performance/targets/${id}`, data),
  deleteTarget: (id: string) => apiClient.delete<ApiResponse<any>>(`/performance/targets/${id}`),
  getKpiDefinitions: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/performance/kpis', { params: filters }),
  createKpiDefinition: (data: any) => apiClient.post<ApiResponse<any>>('/performance/kpis', data),
  getKpiMaster: () => apiClient.get<ApiResponse<any[]>>('/performance/kpi-master'),
  createKpiMaster: (data: any) => apiClient.post<ApiResponse<any>>('/performance/kpi-master', data),
  updateKpiMaster: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/performance/kpi-master/${id}`, data),
  deleteKpiMaster: (id: string) => apiClient.delete<ApiResponse<any>>(`/performance/kpi-master/${id}`),
  copyKpiDefinitions: (data: any) => apiClient.post<ApiResponse<any>>('/performance/kpis/copy', data),
  updateKpiDefinition: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/performance/kpis/${id}`, data),
  deleteKpiDefinition: (id: string) => apiClient.delete<ApiResponse<any>>(`/performance/kpis/${id}`),
  getKpiSummary: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/performance/kpi-summary', { params: filters }),
  getKpiEntries: (filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/performance/kpi-entries', { params: filters }),
  createKpiEntry: (data: any) => apiClient.post<ApiResponse<any>>('/performance/kpi-entries', data),
  updateKpiEntry: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/performance/kpi-entries/${id}`, data),
  getProjections: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/performance/projections', { params: filters }),
  saveProjection: (data: any) => apiClient.put<ApiResponse<any>>('/performance/projections', data),
  deleteProjection: (id: string) => apiClient.delete<ApiResponse<any>>(`/performance/projections/${id}`),
  getKpiAudit: (filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/performance/kpi-audit', { params: filters }),
  getMeetingReport: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/performance/meeting-report', { params: filters }),
  deleteKpiEntry: (id: string) => apiClient.delete<ApiResponse<any>>(`/performance/kpi-entries/${id}`),

  getQuestionMaster: () => apiClient.get<any>('/questionnaire-master'),
  createQuestion: (data: any) => apiClient.post<ApiResponse<any>>('/questionnaire-master', data),
  updateQuestion: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/questionnaire-master/${id}`, data),
  deleteQuestion: (id: string) => apiClient.delete<ApiResponse<any>>(`/questionnaire-master/${id}`),
  setStageMandatory: (stage: string, mandatory: boolean) =>
    apiClient.patch<ApiResponse<any>>(`/questionnaire-master/stages/${encodeURIComponent(stage)}`, { mandatory }),
  getStageHistory: (oppId: string) => apiClient.get<ApiResponse<any>>(`/opportunities/${oppId}/stage-history`),
  getQuestionnaire: (oppId: string) => apiClient.get<ApiResponse<any>>(`/opportunities/${oppId}/questionnaire`),
  saveQuestionAnswer: (oppId: string, key: string, data: { value?: string | null; status?: string }) =>
    apiClient.put<ApiResponse<any>>(`/opportunities/${oppId}/questionnaire/${key}`, data),
  getQuestionHistory: (oppId: string, key: string) =>
    apiClient.get<ApiResponse<any[]>>(`/opportunities/${oppId}/questionnaire/${key}/history`),
  polishText: (data: { text: string; context: string }) => apiClient.post<ApiResponse<any>>('/text/polish', data),
  getTextStatus: () => apiClient.get<ApiResponse<any>>('/text/status'),

  // Client issue log (issues inside tickets, with stage tracking)
  getIssueAssignees: () => apiClient.get<ApiResponse<any[]>>('/issues/assignees'),
  getIssueWorkflow: () => apiClient.get<ApiResponse<any>>('/issues/workflow'),
  getIssueClients: (filters?: Record<string, any>) => apiClient.get<any>('/issues/clients', { params: filters }),
  getIssues: (filters?: Record<string, any>) => apiClient.get<PaginatedResponse<any>>('/issues', { params: filters }),
  createIssue: (data: any) => apiClient.post<ApiResponse<any>>('/issues', data),
  updateIssue: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/issues/${id}`, data),
  moveIssueStage: (id: string, data: any) => apiClient.post<any>(`/issues/${id}/stage`, data),
  getIssueSlaReport: (filters?: Record<string, any>) => apiClient.get<ApiResponse<any>>('/issues/sla-report', { params: filters }),
  getIssueHistory: (id: string) => apiClient.get<ApiResponse<any[]>>(`/issues/${id}/history`),
  deleteIssue: (id: string) => apiClient.delete<ApiResponse<any>>(`/issues/${id}`),
  getClientTickets: (accountId: string) => apiClient.get<any>('/tickets', { params: { accountId, limit: 200 } }),
  createTicketQuick: (data: any) => apiClient.post<ApiResponse<any>>('/tickets', data),

  getSalesHealth: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/reports/sales-health', { params: filters }),

  getPipelineReport: () =>
    apiClient.get<ApiResponse<any>>('/reports/pipeline'),

  getSalesReport: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/reports/sales', { params: filters }),

  // Suppliers (master data)
  getSuppliers: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/suppliers', { params: filters }),
  createSupplier: (data: any) => apiClient.post<ApiResponse<any>>('/suppliers', data),
  updateSupplier: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/suppliers/${id}`, data),
  deleteSupplier: (id: string) => apiClient.delete<ApiResponse<void>>(`/suppliers/${id}`),

  // Product categories (master data)
  getProductCategories: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/product-categories', { params: filters }),
  createProductCategory: (data: any) => apiClient.post<ApiResponse<any>>('/product-categories', data),
  updateProductCategory: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/product-categories/${id}`, data),
  deleteProductCategory: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/product-categories/${id}`),

  // Countries (master data)
  getCountries: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/countries', { params: filters }),
  createCountry: (data: any) => apiClient.post<ApiResponse<any>>('/countries', data),

  // Prospect options (master data for the Prospecting questionnaire)
  getProspectOptions: (category?: string) =>
    apiClient.get<ApiResponse<any[]>>('/prospect-options', { params: category ? { category } : undefined }),
  createProspectOption: (data: { category: string; name: string }) => apiClient.post<ApiResponse<any>>('/prospect-options', data),
  updateProspectOption: (id: string, data: { name?: string; isActive?: boolean }) =>
    apiClient.patch<ApiResponse<any>>(`/prospect-options/${id}`, data),

  // Company types (master data: what kind of company an account is)
  getCompanyTypes: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/company-types', { params: filters }),
  createCompanyType: (data: any) => apiClient.post<ApiResponse<any>>('/company-types', data),
  updateCompanyType: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/company-types/${id}`, data),
  deleteCompanyType: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/company-types/${id}`),

  // Task categories (master data for the Task Manager dropdown)
  getTaskCategories: (filters?: Record<string, any>) => apiClient.get<ApiResponse<any[]>>('/task-categories', { params: filters }),
  createTaskCategory: (data: any) => apiClient.post<ApiResponse<any>>('/task-categories', data),
  updateTaskCategory: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/task-categories/${id}`, data),
  deleteTaskCategory: (id: string) => apiClient.delete<ApiResponse<any>>(`/task-categories/${id}`),

  // Designations (master data)
  getDesignations: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/designations', { params: filters }),
  createDesignation: (data: any) => apiClient.post<ApiResponse<any>>('/designations', data),
  updateDesignation: (id: string, data: any) =>
    apiClient.patch<ApiResponse<any>>(`/designations/${id}`, data),
  deleteDesignation: (id: string) =>
    apiClient.delete<ApiResponse<void>>(`/designations/${id}`),

  // Account stakeholders (buying-committee onboarding)
  getAccountStakeholders: (accountId: string) =>
    apiClient.get<ApiResponse<any[]>>(`/accounts/${accountId}/stakeholders`),
  saveAccountStakeholders: (accountId: string, stakeholders: Array<{ role: string; name?: string; email?: string; phone?: string; designationId?: string }>) =>
    apiClient.put<ApiResponse<any[]>>(`/accounts/${accountId}/stakeholders`, { stakeholders }),
  getAccountOnboardingStatus: (accountId: string) =>
    apiClient.get<ApiResponse<{ complete: boolean; missingRoles: string[] }>>(`/accounts/${accountId}/onboarding-status`),

  // Teams / groups (hierarchical; drives "team" scope visibility)
  getTeams: () => apiClient.get<ApiResponse<any[]>>('/teams'),
  createTeam: (data: any) => apiClient.post<ApiResponse<any>>('/teams', data),
  updateTeam: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/teams/${id}`, data),
  deleteTeam: (id: string) => apiClient.delete<ApiResponse<void>>(`/teams/${id}`),
  getTeamMembers: (id: string) => apiClient.get<ApiResponse<any[]>>(`/teams/${id}/members`),
  setUserTeam: (teamId: string, userId: string) =>
    apiClient.post<ApiResponse<any>>(`/teams/${teamId}/members`, { userId }),
  removeUserFromTeam: (teamId: string, userId: string) =>
    apiClient.delete<ApiResponse<any>>(`/teams/${teamId}/members/${userId}`),

  // Sales visits / calls (Sales Report source)
  getSalesVisits: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/sales-visits', { params: filters }),
  createSalesVisit: (data: any) => apiClient.post<ApiResponse<any>>('/sales-visits', data),
  updateSalesVisit: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/sales-visits/${id}`, data),
  deleteSalesVisit: (id: string) => apiClient.delete<ApiResponse<void>>(`/sales-visits/${id}`),

  // Sales activity KPIs (what each salesperson has done over a date range)
  getSalesActivitySummary: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any>>('/sales-activity/summary', { params: filters }),
  getSalesActivityOptions: (params?: Record<string, any>) => apiClient.get<ApiResponse<any>>('/sales-activity/options', { params }),

  // Daily KPI verification: CRM values, supervisor values, approval and weightage
  getKpiDays: (params: Record<string, any>) => apiClient.get<ApiResponse<any>>('/kpi-verification/days', { params }),
  saveKpiSupervisorValue: (data: Record<string, any>) => apiClient.put<ApiResponse<any>>('/kpi-verification/values', data),
  approveKpiDay: (data: Record<string, any>) => apiClient.post<ApiResponse<any>>('/kpi-verification/approve', data),
  getKpiWeights: () => apiClient.get<ApiResponse<any[]>>('/kpi-verification/weights'),
  unlockKpiDay: (data: { userId: string; day: string }) => apiClient.post<ApiResponse<any>>('/kpi-verification/unlock', data),
  getKpiTargets: () => apiClient.get<ApiResponse<any>>('/kpi-verification/targets'),
  saveKpiTarget: (data: { userId: string; metricKey: string; target: number | null }) =>
    apiClient.put<ApiResponse<any>>('/kpi-verification/targets', data),
  saveKpiWeights: (weights: Array<{ metricKey: string; weight: number }>) =>
    apiClient.put<ApiResponse<any[]>>('/kpi-verification/weights', { weights }),

  // Expense management (with approval workflow)
  getExpenses: (filters?: Record<string, any>) =>
    apiClient.get<ApiResponse<any[]>>('/expenses', { params: filters }),
  createExpense: (data: any) => apiClient.post<ApiResponse<any>>('/expenses', data),
  updateExpense: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/expenses/${id}`, data),
  // Task Manager: one person assigns a task to another
  getTasks: (params?: Record<string, any>) => apiClient.get<ApiResponse<any[]>>('/tasks', { params }),
  getTaskAssignees: () => apiClient.get<ApiResponse<any[]>>('/tasks/assignees'),
  createTask: (data: any) => apiClient.post<ApiResponse<any>>('/tasks', data),
  updateTask: (id: string, data: any) => apiClient.patch<ApiResponse<any>>(`/tasks/${id}`, data),
  deleteTask: (id: string) => apiClient.delete<ApiResponse<any>>(`/tasks/${id}`),
  getTaskFollowups: (id: string) => apiClient.get<ApiResponse<any[]>>(`/tasks/${id}/followups`),
  addTaskFollowup: (id: string, data: { note: string; nextFollowupDate: string | null }) =>
    apiClient.post<ApiResponse<any[]>>(`/tasks/${id}/followups`, data),
  decideExpense: (id: string, decision: 'Approved' | 'Rejected', notes?: string) =>
    apiClient.post<ApiResponse<any>>(`/expenses/${id}/decision`, { decision, notes }),
  deleteExpense: (id: string) => apiClient.delete<ApiResponse<void>>(`/expenses/${id}`),

  // Audit logs and activity tracking
  getRecentChanges: (days: number = 30, limit: number = 50) => {
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - days);
    return apiClient.get<PaginatedResponse<any>>('/audit-logs', {
      params: { limit, fromDate: fromDate.toISOString() },
    });
  },
  getAuditLogs: (filters?: Record<string, any>) =>
    apiClient.get<PaginatedResponse<any>>('/audit-logs', { params: filters }),
};

export default apiClient;
