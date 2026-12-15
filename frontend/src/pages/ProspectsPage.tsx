import React, { useState, useEffect, useMemo } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Chip,
  Card,
  CardContent,
  Stack,
  Typography,
  Grid,
  OutlinedInput,
  InputAdornment,
  ToggleButton,
  ToggleButtonGroup,
  Alert,
  Snackbar,
} from '@mui/material';
import { Search as SearchIcon, ViewAgendaOutlined as ListIcon, ViewWeekOutlined as KanbanIcon } from '@mui/icons-material';
import StaffFilter from '@components/StaffFilter';
import { SortableHeaderCell, SortState } from '@components/SortControl';
import Layout from '@components/Layout';
import AssignOwner from '@components/AssignOwner';
import BuyingCommitteeViewDialog from '@components/BuyingCommitteeViewDialog';
import ConfirmDialog from '@components/ConfirmDialog';
import NoCommitteeChip from '@components/NoCommitteeChip';
import ProspectQualificationForm, { LeadQualificationAnswers, leadQualificationMissing } from '@components/ProspectQualificationForm';
import useAuth from '@hooks/useAuth';
import { debounce } from '@utils/debounce';
import { apiClient, api } from '../services/api';
import { Lead, Account } from '../types';
import { formatCurrency } from '@utils/format';

const statusColor: Record<string, 'info' | 'primary' | 'success' | 'error' | 'warning'> = {
  Open: 'info',
  Prospect: 'primary',
  Disqualified: 'error',
};

const statusDisplay: Record<string, string> = {
  Open: 'Open',
  Prospect: 'Prospect',
  Converted: 'Converted',
  Disqualified: 'Disqualified',
};

export default function ProspectsPage() {
  const { hasPermission } = useAuth();
  const canDelete = hasPermission('leads', 'delete');

  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [confirmDelete, setConfirmDelete] = useState<{ open: boolean; leadId: string | null }>({ open: false, leadId: null });

  // Filters
  const [search, setSearch] = useState(''); // Actual search value (used for API)
  const [searchLocal, setSearchLocal] = useState(''); // Local state for instant UI feedback
  const [statusFilter, setStatusFilter] = useState('active');
  const [sourceFilter, setSourceFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');

  // Debounce search input - 300ms delay to reduce API calls
  const debouncedSearch = useMemo(
    () => debounce((val: string) => setSearch(val), 300),
    []
  );

  // Memoize kanban columns to prevent recalculation on every render
  const kanbanColumns = useMemo(() => [
    { key: 'Open', statuses: ['Open'], label: 'Open' },
    { key: 'Prospect', statuses: ['Prospect', 'Converted'], label: 'Prospect' },
    { key: 'Disqualified', statuses: ['Disqualified'], label: 'Disqualified' }
  ], []);

  // Dialogs
  const [openCreate, setOpenCreate] = useState(false);
  const [openEdit, setOpenEdit] = useState<Lead | null>(null);
  const [saveError, setSaveError] = useState('');
  const [engagementOpen, setEngagementOpen] = useState(false);
  const [engagement, setEngagement] = useState<Record<string, string>>({});

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [regionFilter, setRegionFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [leadSort, setLeadSort] = useState<SortState>({ sortBy: 'createdAt', sortDir: 'desc' });
  const [accountContacts, setAccountContacts] = useState<any[]>([]);
  // Lead qualification answers for the selected account; all ten are needed before a lead is saved.
  const [lqAnswers, setLqAnswers] = useState<LeadQualificationAnswers>({});
  const lqMissing = leadQualificationMissing(lqAnswers);

  const location = useLocation();
  const navigate = useNavigate();
  // Message shown after a lead is sent here to be converted to a prospect.
  const [notice, setNotice] = useState('');

  // Opens the Add Prospect form for an account: its contact, company and committee are filled in,
  // and the qualification questions are shown for the user to answer.
  const startConversion = async (accountId: string) => {
    try {
      const [acctRes, contactsRes] = await Promise.all([
        api.getAccount(accountId),
        api.getAccountContacts(accountId),
      ]);
      const acct = acctRes.data.data;
      const contacts: any[] = contactsRes.data.data || [];
      const contact = contacts[0];
      const [firstWord, ...rest] = (acct.contactPerson || '').trim().split(/\s+/);
      // The account's existing prospects (one per product). The newest one supplies the deal details,
      // so a second product only needs its product chosen.
      const existing = await api.getLeads(1, 50, { accountId, status: 'all' }).then((r) => (r.data.data || []) as any[]).catch(() => [] as any[]);
      const latest = [...existing].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
      setAccountContacts(contacts);
      setLqAnswers((acct.leadQualification || {}) as LeadQualificationAnswers);
      setForm((f: any) => ({
        ...f,
        accountId,
        company: acct.name || '',
        region: acct.region || latest?.region || '',
        country: acct.country || latest?.country || '',
        firstName: contact?.firstName || firstWord || latest?.firstName || '',
        lastName: contact?.lastName || rest.join(' ') || latest?.lastName || '',
        email: contact?.email || acct.email || latest?.email || '',
        phoneNumber: contact?.phoneNumber || acct.phoneNumber || latest?.phoneNumber || '',
        remark: acct.remark || latest?.remark || '',
        value: latest?.value != null ? String(latest.value) : '',
        expectedCloseDate: latest?.expectedCloseDate ? String(latest.expectedCloseDate).slice(0, 10) : '',
        source: latest?.source || '',
        supplierList: Array.isArray(latest?.supplierList) ? latest.supplierList : [],
        businessVolume: latest?.businessVolume != null ? String(latest.businessVolume) : '',
        // The product is the one thing to choose for each new prospect.
        productIds: [],
      }));
      setSaveError('');
      setOpenCreate(true);
      setNotice(`Converting ${acct.name} to a prospect. Choose the product, check the details, then click Convert as prospect.`);
    } catch (e: any) {
      alert(e.response?.data?.error || 'Could not open the account for conversion');
    }
  };

  useEffect(() => {
    const convertAccountId = (location.state as { convertAccountId?: string } | null)?.convertAccountId;
    if (!convertAccountId) return;
    // Clear the state so a refresh does not reopen the form.
    navigate(location.pathname, { replace: true, state: null });
    startConversion(convertAccountId);
    /* eslint-disable-next-line */
  }, [location.state]);

  const [form, setForm] = useState({
    accountId: '',
    firstName: '',
    lastName: '',
    email: '',
    company: '',
    phoneNumber: '',
    value: '',
    expectedCloseDate: '',
    productIds: [] as string[],
    remark: '',
    source: '',
    status: '',
    businessVolume: '',
    supplierList: [] as string[],
    region: '',
    country: '',
  });

  const fetchLeads = React.useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: pageSize };
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (sourceFilter) params.source = sourceFilter;
      if (ownerFilter) params.ownerId = ownerFilter;
      if (dateFromFilter) params.fromDate = dateFromFilter;
      if (dateToFilter) params.toDate = dateToFilter;
      if (regionFilter) params.region = regionFilter;
      if (countryFilter) params.country = countryFilter;
      params.sortBy = leadSort.sortBy;
      params.sortDir = leadSort.sortDir;

      const response = await apiClient.get('/leads', { params });
      setLeads(response.data.data || []);
      setTotal(response.data.meta?.total || 0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, statusFilter, sourceFilter, ownerFilter, dateFromFilter, dateToFilter, regionFilter, countryFilter, leadSort]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sourceFilter, ownerFilter, dateFromFilter, dateToFilter, regionFilter, countryFilter]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  // Accounts drive the required "Select Account" step, so a failed load must be
  // visible and retryable rather than leaving an unexplained empty dropdown.
  useEffect(() => {
    // Load data once on mount (in parallel for speed). allSettled, not all: these
    // dropdowns are independent, and one endpoint the current role cannot read
    // must not discard the others' results.
    Promise.allSettled([
      apiClient.get('/products'),
      apiClient.get('/suppliers'),
    ]).then(([p, s]) => {
      if (p.status === 'fulfilled') setProducts(p.value.data?.data ?? []);
      else console.error('Error loading products:', p.reason);

      if (s.status === 'fulfilled') setSuppliers(s.value.data?.data ?? []);
      else console.error('Error loading suppliers:', s.reason);
    });
  }, []);

  const handleCreate = async () => {
    try {
      if (!form.accountId) {
        alert('Please select an account first');
        return;
      }
      if (lqMissing.length) {
        alert(`Answer the customer engagement questions first: ${lqMissing.length} mandatory question(s) still open.`);
        return;
      }
      const missingDetails = PROSPECT_DETAILS.filter((d) => !d.filled(form)).map((d) => d.label);
      if (missingDetails.length) {
        alert(`Fill in every prospect detail first: ${missingDetails.join(', ')}.`);
        return;
      }
      // If this customer is already a prospect (for another product), the new prospects go straight to Prospect.
      // A failed lookup stops the save: a duplicate must never slip through because the check did not run.
      let existing: any[];
      let sameEmail: any[];
      try {
        existing = (await api.getLeads(1, 50, { accountId: form.accountId, status: 'all' })).data.data || [];
        const email = String(form.email ?? '').trim();
        sameEmail = email
          ? ((await api.getLeads(1, 50, { search: email, status: 'all' })).data.data || []).filter(
              (x: any) => String(x.email ?? '').trim().toLowerCase() === email.toLowerCase()
            )
          : [];
      } catch (e: any) {
        alert(`Could not check for duplicates, so the prospect was not created: ${e?.response?.data?.error || e?.message || 'request failed'}`);
        return;
      }
      // The same product cannot be a prospect twice for this customer.
      const duplicateProducts = existing.filter((x) => form.productIds.includes(x.productId));
      if (duplicateProducts.length) {
        const names = [...new Set(duplicateProducts.map((x) => x.productName || 'this product'))].join(', ');
        alert(`${form.company || 'This customer'} is already a prospect for ${names}. Choose a different product.`);
        return;
      }
      // Warn about any duplicate: another prospect for this customer, or one with the same email. Confirm before creating.
      const duplicates = [...new Map([...existing, ...sameEmail].map((x: any) => [x.id, x])).values()];
      if (duplicates.length) {
        const lines = duplicates.slice(0, 8).map((x: any) =>
          `- ${`${x.firstName ?? ''} ${x.lastName ?? ''}`.trim() || 'Unnamed'} | ${x.email || '-'} | ${x.account?.name || x.company || '-'} | ${x.productName || 'no product'} | ${x.status}`
        );
        const more = duplicates.length > 8 ? `\n...and ${duplicates.length - 8} more` : '';
        if (!window.confirm(`Possible duplicate: ${duplicates.length} existing prospect(s) match this customer or email:\n${lines.join('\n')}${more}\n\nCreate this prospect anyway?`)) {
          return;
        }
      }
      // The answers are kept on the account, so they are asked once and reused for every product.
      await api.updateAccount(form.accountId, { leadQualification: lqAnswers });
      const productNames = form.productIds.map((id) => products.find((p) => p.id === id)?.name).filter(Boolean);
      const createdRes = await apiClient.post('/leads', {
        accountId: form.accountId,
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        company: form.company,
        phoneNumber: form.phoneNumber,
        value: form.value ? Number(form.value) : 0,
        expectedCloseDate: form.expectedCloseDate || undefined,
        source: form.source || undefined,
        productIds: form.productIds,
        productNames: productNames,
        remark: form.remark,
        businessVolume: form.businessVolume ? Number(form.businessVolume) : undefined,
        supplierList: form.supplierList,
        region: form.region || undefined,
        country: form.country || undefined,
      });
      setOpenCreate(false);
      setLqAnswers({});
      setForm({
        accountId: '',
        firstName: '',
        lastName: '',
        email: '',
        company: '',
        phoneNumber: '',
        value: '',
        expectedCloseDate: '',
        productIds: [],
        remark: '',
        source: '',
        status: '',
        businessVolume: '',
        supplierList: [],
        region: '',
        country: '',
      });
      fetchLeads();
    } catch (error: any) {
      console.error('Error creating prospect:', error);
      alert(error.response?.data?.error || 'Failed to create prospect');
    }
  };

  const handleUpdate = async () => {
    if (!openEdit) return;
    try {
      const productNames = form.productIds.map((id) => products.find((p) => p.id === id)?.name).filter(Boolean);

      await apiClient.patch(`/leads/${openEdit.id}`, {
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        company: form.company,
        phoneNumber: form.phoneNumber,
        value: form.value ? Number(form.value) : 0,
        expectedCloseDate: form.expectedCloseDate || undefined,
        source: form.source || undefined,
        productIds: form.productIds,
        productNames: productNames,
        remark: form.remark,
        businessVolume: form.businessVolume ? Number(form.businessVolume) : undefined,
        supplierList: form.supplierList,
        region: form.region || undefined,
        country: form.country || undefined,
      });
      setOpenEdit(null);
      fetchLeads();
    } catch (error: any) {
      console.error('Error updating prospect:', error);
      // The server refuses a stage move whose questionnaire is incomplete; show why.
      setSaveError(error?.response?.data?.error || error?.response?.data?.message || error?.message || 'Could not update the prospect');
    }
  };

  // Qualified -> prospect once the qualification questions are answered. An open prospect is qualified on the way.
  const handleConvertToProspect = async () => {
    if (!openEdit) return;
    if (lqMissing.length) {
      setSaveError(`Answer the customer engagement questions first: ${lqMissing.length} still open.`);
      return;
    }
    try {
      await api.updateAccount(form.accountId, { leadQualification: lqAnswers });
      await api.updateLeadStatus(openEdit.id, 'Prospect');
      setOpenEdit(null);
      fetchLeads();
    } catch (error: any) {
      setSaveError(error.response?.data?.error || 'Could not convert to prospect');
    }
  };

  // Disqualifying keeps the prospect on record, marked Disqualified.
  const handleDisqualify = async () => {
    if (!openEdit) return;
    if (!window.confirm(`Disqualify ${openEdit.company || openEdit.firstName}? It stays on record as disqualified.`)) return;
    try {
      await api.updateLeadStatus(openEdit.id, 'Disqualified');
      setOpenEdit(null);
      fetchLeads();
    } catch (error: any) {
      setSaveError(error.response?.data?.error || 'Could not disqualify the prospect');
    }
  };

  // Converts the prospect to an opportunity at Customer engagement, then opens the Opportunities page.
  const handleConvertToOpportunity = async () => {
    if (!openEdit) return;
    try {
      // Customer engagement questions are optional: only the answered ones are sent.
      await apiClient.post(`/leads/${openEdit.id}/convert-to-opportunity`, {
        engagement: Object.fromEntries(
          CUSTOMER_ENGAGEMENT.filter((q) => (engagement[q.key] || '').trim()).map((q) => [q.key, engagement[q.key].trim()])
        ),
      });
      setEngagementOpen(false);
      setOpenEdit(null);
      navigate('/opportunities');
    } catch (error: any) {
      setSaveError(error.response?.data?.error || 'Could not convert to an opportunity');
    }
  };

  const handleDelete = (leadId: string) => {
    setConfirmDelete({ open: true, leadId });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete.leadId) return;
    try {
      await apiClient.delete(`/leads/${confirmDelete.leadId}`);
      setConfirmDelete({ open: false, leadId: null });
      fetchLeads();
    } catch (error: any) {
      console.error('Error deleting prospect:', error);
      setConfirmDelete({ open: false, leadId: null });
    }
  };

  // The prospect form filled from an existing prospect. Editing keeps its products; duplicating starts with none.
  const formFromLead = (lead: Lead, productIds: string[]) => ({
    accountId: (lead as any).accountId || '',
    firstName: lead.firstName,
    lastName: lead.lastName,
    email: lead.email,
    company: lead.company || '',
    phoneNumber: lead.phoneNumber || '',
    value: lead.value.toString(),
    expectedCloseDate: lead.expectedCloseDate ? lead.expectedCloseDate.toString().split('T')[0] : '',
    source: lead.source || '',
    status: lead.status || '',
    productIds,
    remark: lead.remark || '',
    businessVolume: (lead as any).businessVolume != null ? String((lead as any).businessVolume) : '',
    supplierList: (lead as any).supplierList || [],
    region: (lead as any).region || '',
    country: (lead as any).country || '',
  });

  const productIdsOf = (lead: Lead): string[] =>
    (lead as any).productIds && (lead as any).productIds.length > 0 ? (lead as any).productIds : lead.productId ? [lead.productId] : [];

  const handleOpenEdit = (lead: Lead) => {
    setOpenEdit(lead);
    setSaveError('');
    api.getAccount((lead as any).accountId).then((res) => setLqAnswers((res.data.data?.leadQualification || {}) as LeadQualificationAnswers)).catch(() => setLqAnswers({}));
    setForm(formFromLead(lead, productIdsOf(lead)));
  };


  return (
    <Layout>
      <Box sx={{ p: 3 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4">
            Prospects Management
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <ToggleButtonGroup
              value={viewMode}
              exclusive
              onChange={(_, newMode) => {
                if (newMode !== null) setViewMode(newMode);
              }}
              size="small"
            >
              <ToggleButton value="list" aria-label="list view">
                <ListIcon sx={{ mr: 0.5 }} />
                List
              </ToggleButton>
              <ToggleButton value="kanban" aria-label="kanban view">
                <KanbanIcon sx={{ mr: 0.5 }} />
                Kanban
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Box>

        {/* Filters */}
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6} md={3}>
                <OutlinedInput
                  fullWidth
                  placeholder="Search by name, email, company..."
                  value={searchLocal}
                  onChange={(e) => {
                    setSearchLocal(e.target.value); // Instant UI feedback
                    debouncedSearch(e.target.value); // Debounced API call
                  }}
                  startAdornment={
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  }
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  select
                  label="Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  size="small"
                >
                  <MenuItem value="active">Active prospects</MenuItem>
                  <MenuItem value="all">All</MenuItem>
                  <MenuItem value="Open">Open</MenuItem>
                  <MenuItem value="Prospect">Prospect</MenuItem>
                  <MenuItem value="Converted">Converted</MenuItem>
                  <MenuItem value="Disqualified">Disqualified</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  select
                  label="Source"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  size="small"
                >
                  <MenuItem value="">All Sources</MenuItem>
                  <MenuItem value="inbound">Inbound</MenuItem>
                  <MenuItem value="referral">Referral</MenuItem>
                  <MenuItem value="cold outreach">Cold Outreach</MenuItem>
                  <MenuItem value="website">Website</MenuItem>
                  <MenuItem value="event">Event</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <StaffFilter value={ownerFilter} onChange={setOwnerFilter} label="Staff (owner)" />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="From Date"
                  type="date"
                  value={dateFromFilter}
                  onChange={(e) => setDateFromFilter(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="To Date"
                  type="date"
                  value={dateToFilter}
                  onChange={(e) => setDateToFilter(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="Region"
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  size="small"
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="Country"
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value)}
                  size="small"
                />
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {/* List View */}
        {viewMode === 'list' && (
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <SortableHeaderCell label="Name" sortKey="name" sort={leadSort} onSort={setLeadSort} />
                  <TableCell>Owner</TableCell>
                  <TableCell>Email</TableCell>
                  <SortableHeaderCell label="Company" sortKey="company" sort={leadSort} onSort={setLeadSort} />
                  <SortableHeaderCell label="Country" sortKey="country" sort={leadSort} onSort={setLeadSort} />
                  <SortableHeaderCell label="Agency Tier" sortKey="tier" sort={leadSort} onSort={setLeadSort} />
                  <SortableHeaderCell label="Value" sortKey="value" sort={leadSort} onSort={setLeadSort} />
                  <SortableHeaderCell label="Status" sortKey="status" sort={leadSort} onSort={setLeadSort} />
                  <TableCell>Product</TableCell>
                  <SortableHeaderCell label="Created" sortKey="createdAt" sort={leadSort} onSort={setLeadSort} />
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {leads.map((lead) => (
                  <LeadTableRow
                    key={lead.id}
                    lead={lead}
                    onEdit={handleOpenEdit}
                    onDelete={handleDelete}
                    canDelete={canDelete}
                    onAssigned={fetchLeads}
                  />
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {/* Kanban View */}
        {viewMode === 'kanban' && (
          <Box sx={{ display: 'flex', gap: 2, overflowX: 'auto', pb: 2 }}>
            {kanbanColumns.map((column) => {
              const statusLeads = leads.filter((lead) => column.statuses.includes(lead.status));
              return (
                <Box
                  key={column.key}
                  sx={{
                    flex: '0 0 320px',
                    bgcolor: 'action.hover',
                    borderRadius: 2,
                    p: 2,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                    <Chip
                      label={column.label}
                      color={statusColor[column.key] || 'default'}
                      size="small"
                    />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {statusLeads.length}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {statusLeads.map((lead) => (
                      <Card
                        key={lead.id}
                        sx={{
                          cursor: 'pointer',
                          '&:hover': { boxShadow: 3 },
                        }}
                        onClick={() => handleOpenEdit(lead)}
                      >
                        <CardContent sx={{ pb: 1 }}>
                          <Typography sx={{ fontWeight: 600, mb: 1 }} noWrap>
                            {lead.firstName} {lead.lastName}
                          </Typography>
                          <NoCommitteeChip buyingCommitteeCount={lead.buyingCommitteeCount} hasBuyingCommittee={lead.hasBuyingCommittee} />
                          <Typography variant="body2" color="textSecondary" noWrap>
                            {lead.email}
                          </Typography>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
                            <Typography variant="body2" color="textSecondary">
                              Value
                            </Typography>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {formatCurrency(lead.value)}
                            </Typography>
                          </Box>
                          {((lead as any).productNames && (lead as any).productNames.length > 0 || lead.productName) && (
                            <Box sx={{ mt: 1, pt: 1, borderTop: '1px solid #eee' }}>
                              <Typography variant="caption" color="textSecondary">
                                {(lead as any).productNames && (lead as any).productNames.length > 0
                                  ? (lead as any).productNames.join(', ')
                                  : lead.productName}
                              </Typography>
                            </Box>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </Box>
                </Box>
              );
            })}
          </Box>
        )}

        <Snackbar open={!!notice} autoHideDuration={8000} onClose={() => setNotice('')} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
          <Alert severity="info" onClose={() => setNotice('')}>{notice}</Alert>
        </Snackbar>
        {/* Create/Edit Dialog */}
        <Dialog open={openCreate || !!openEdit} onClose={() => { setOpenCreate(false); setOpenEdit(null); }} maxWidth="sm" fullWidth>
          <DialogTitle>{openEdit ? 'Edit Prospect' : 'Add New Prospect'}</DialogTitle>
          <DialogContent sx={{ pt: 2 }}>
            <TextField fullWidth disabled label="Company" value={form.company || ''} sx={{ mb: 3 }} />

            {form.accountId && (
              <>
                <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600 }}>
                  Step 1: Prospect Details
                </Typography>
                <TextField error={!String([form.firstName, form.lastName].filter(Boolean).join(' ')).trim()} required
                  fullWidth
                  label="Contact Person"
                  value={[form.firstName, form.lastName].filter(Boolean).join(' ')}
                  onChange={(e) => {
                    // Match the account model, which stores a single contact
                    // person. Split into first/last for the lead record
                    // (first word -> firstName, remainder -> lastName).
                    const parts = e.target.value.replace(/\s+/g, ' ').trimStart().split(' ');
                    setForm({
                      ...form,
                      firstName: parts[0] || '',
                      lastName: parts.slice(1).join(' ') || '',
                    });
                  }}
                  disabled={accountContacts.length > 0}
                  sx={{ mb: 2 }}
                  helperText={accountContacts.length > 0 ? 'Auto-populated from account contact' : "From the account's contact person — edit if needed"}
                />
                <TextField error={!String(form.email).trim()} required
                  fullWidth
                  label="Email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  disabled={accountContacts.length > 0}
                  sx={{ mb: 2 }}
                  helperText={accountContacts.length > 0 ? 'Auto-populated from account contact' : "From the account — edit if needed"}
                />
                {accountContacts.length > 0 && (
                  <TextField
                    fullWidth
                    select
                    label="Switch Contact (Optional)"
                    value={form.firstName && form.lastName ? accountContacts.find((c) => c.firstName === form.firstName && c.lastName === form.lastName)?.id || '' : ''}
                    onChange={(e) => {
                      const contact = accountContacts.find((c) => c.id === e.target.value);
                      if (contact) {
                        setForm({
                          ...form,
                          firstName: contact.firstName || '',
                          lastName: contact.lastName || '',
                          phoneNumber: contact.phoneNumber || '',
                          email: contact.email || '',
                        });
                      } else if (e.target.value === '') {
                        setForm({
                          ...form,
                          firstName: '',
                          lastName: '',
                          phoneNumber: '',
                          email: '',
                        });
                      }
                    }}
                    sx={{ mb: 2 }}
                    helperText={`Select different contact from this account (${accountContacts.length} available)`}
                  >
                    <MenuItem value="">-- Clear Selection --</MenuItem>
                    {accountContacts.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.firstName} {c.lastName} {c.jobTitle ? `(${c.jobTitle})` : ''}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                <TextField error={!String(form.phoneNumber).trim()} required
                  fullWidth
                  label="Phone"
                  value={form.phoneNumber}
                  onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  disabled={accountContacts.length > 0}
                  sx={{ mb: 2 }}
                  helperText={accountContacts.length > 0 ? 'Auto-populated from account contact' : "From the account — edit if needed"}
                />
            <TextField error={!String(form.value).trim()} required
              fullWidth
              label="Value"
              type="number"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              sx={{ mb: 2 }}
            />
            <TextField error={!String(form.expectedCloseDate).trim()} required
              fullWidth
              label="Expected Close Date"
              type="date"
              value={form.expectedCloseDate}
              onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })}
              InputLabelProps={{ shrink: true }}
              sx={{ mb: 2 }}
            />
            <TextField error={!String(form.source).trim()} required
              fullWidth
              select
              label="Source"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              sx={{ mb: 2 }}
            >
              <MenuItem value="">Select Source</MenuItem>
              <MenuItem value="inbound">Inbound</MenuItem>
              <MenuItem value="referral">Referral</MenuItem>
              <MenuItem value="cold outreach">Cold Outreach</MenuItem>
              <MenuItem value="website">Website</MenuItem>
              <MenuItem value="event">Event</MenuItem>
            </TextField>
            <TextField error={form.productIds.length === 0} required
              fullWidth
              select
              label="Products"
              value={form.productIds}
              onChange={(e) => setForm({ ...form, productIds: e.target.value as unknown as string[] })}
              SelectProps={{
                multiple: true,
                renderValue: (selected) => (selected as string[]).map((id) => products.find((p) => p.id === id)?.name || id).join(', '),
              }}
              helperText="One prospect is created for each product selected."
              sx={{ mb: 1 }}
            >
              {products.map((product) => (
                <MenuItem key={product.id} value={product.id}>
                  {product.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              label="Business Volume"
              type="number"
              value={form.businessVolume}
              onChange={(e) => setForm({ ...form, businessVolume: e.target.value })}
              sx={{ mb: 2 }}
            />
            <TextField error={!String(form.supplierList).trim()} required
              fullWidth
              select
              label="Supplier List (Multi-Select)"
              value={form.supplierList}
              onChange={(e) => setForm({ ...form, supplierList: typeof e.target.value === 'string' ? [e.target.value] : e.target.value })}
              SelectProps={{ multiple: true }}
              helperText={suppliers.length === 0 ? 'No suppliers yet — add them in Supplier Master' : ''}
              sx={{ mb: 2 }}
            >
              {suppliers.map((s) => (
                <MenuItem key={s.id} value={s.name}>{s.name}</MenuItem>
              ))}
            </TextField>
            <TextField error={!String(form.region).trim()} required
              fullWidth
              label="Region"
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              sx={{ mb: 2 }}
            />
            <TextField error={!String(form.country).trim()} required
              fullWidth
              label="Country"
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              sx={{ mb: 2 }}
            />
                <TextField error={!String(form.remark).trim()} required
                  fullWidth
                  label="Remark"
                  multiline
                  rows={3}
                  value={form.remark}
                  onChange={(e) => setForm({ ...form, remark: e.target.value })}
                />
                {!openEdit && (
                <Box sx={{ mt: 3 }}>
                  <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>Step 2: {lqMissing.length ? 'Prospect questionnaire' : 'Customer engagement questionnaire'}</Typography>
                  <ProspectQualificationForm value={lqAnswers} onChange={setLqAnswers} />
                </Box>
                )}
              </>
            )}
            {openEdit && !['Converted', 'Disqualified'].includes(openEdit.status) && (
              <Box sx={{ mt: 3 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>{lqMissing.length ? 'Prospect questionnaire' : 'Customer engagement questionnaire'}</Typography>
                <ProspectQualificationForm value={lqAnswers} onChange={setLqAnswers} />
              </Box>
            )}
            {saveError && <Alert severity="error" sx={{ mt: 2 }} onClose={() => setSaveError('')}>{saveError}</Alert>}
            {!form.accountId && !openEdit && (
              <Box sx={{ p: 2, bgcolor: '#fff3cd', borderRadius: 1, mt: 2 }}>
                <Typography variant="body2" color="textSecondary">
                  ℹ️ Please select an account first to proceed with prospect details.
                </Typography>
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            {openEdit ? (
              <Button onClick={() => { setOpenCreate(false); setOpenEdit(null); }}>Done</Button>
            ) : (
              <Button onClick={() => { setOpenCreate(false); setOpenEdit(null); }}>Cancel</Button>
            )}
            {openEdit && canDelete && (
              <Button color="error" onClick={() => handleDelete(openEdit.id)}>Delete</Button>
            )}
            {openEdit && !['Converted', 'Disqualified'].includes(openEdit.status) && (
              <Button color="error" onClick={handleDisqualify}>Disqualify</Button>
            )}
            {openEdit && openEdit.status === 'Open' && (
              <Button variant="outlined" disabled={lqMissing.length > 0} onClick={handleConvertToProspect}>Convert to prospect</Button>
            )}
            {openEdit && openEdit.status === 'Prospect' && (
              <Button variant="outlined" onClick={() => { setEngagement({}); setEngagementOpen(true); }}>Convert to Customer Engagement</Button>
            )}
            <Button
              onClick={openEdit ? handleUpdate : handleCreate}
              variant="contained"
              disabled={!form.accountId}
            >
              {openEdit ? 'Save' : 'Convert as prospect'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* The Customer engagement questions are answered before a prospect becomes an opportunity. */}
        <Dialog open={engagementOpen} onClose={() => setEngagementOpen(false)} maxWidth="sm" fullWidth>
          <DialogTitle>Customer engagement</DialogTitle>
          <DialogContent sx={{ pt: 2 }}>
            <Stack spacing={2} sx={{ mt: 1 }}>
              {CUSTOMER_ENGAGEMENT.map((q) => (
                <TextField
                  key={q.key}
                  fullWidth
                  multiline
                  minRows={2}
                  label={q.label}
                  value={engagement[q.key] || ''}
                  onChange={(e) => setEngagement({ ...engagement, [q.key]: e.target.value })}
                />
              ))}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setEngagementOpen(false)}>Cancel</Button>
            <Button variant="contained" onClick={handleConvertToOpportunity}>Convert</Button>
          </DialogActions>
        </Dialog>

        <ConfirmDialog
          open={confirmDelete.open}
          title="Delete Prospect"
          message="Are you sure you want to delete this prospect? This cannot be undone."
          confirmText="Delete"
          cancelText="Cancel"
          variant="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDelete({ open: false, leadId: null })}
        />
      </Box>
    </Layout>
  );
}

// Every prospect detail is mandatory before a prospect is created. The label is what the user sees when it is blank.
const PROSPECT_DETAILS: { label: string; filled: (f: any) => boolean }[] = [
  { label: 'Contact first name', filled: (f) => !!f.firstName?.trim() },
  { label: 'Contact last name', filled: (f) => !!f.lastName?.trim() },
  { label: 'Email', filled: (f) => !!f.email?.trim() },
  { label: 'Company', filled: (f) => !!f.company?.trim() },
  { label: 'Phone', filled: (f) => !!f.phoneNumber?.trim() },
  { label: 'Value', filled: (f) => Number(f.value) > 0 },
  { label: 'Expected close date', filled: (f) => !!f.expectedCloseDate },
  { label: 'Source', filled: (f) => !!f.source },
  { label: 'Product', filled: (f) => f.productIds.length > 0 },
  { label: 'Supplier list', filled: (f) => f.supplierList.length > 0 },
  { label: 'Region', filled: (f) => !!f.region?.trim() },
  { label: 'Country', filled: (f) => !!f.country?.trim() },
  { label: 'Remark', filled: (f) => !!f.remark?.trim() },
];

// The Customer engagement questions asked before a prospect becomes an opportunity.
const CUSTOMER_ENGAGEMENT = [
  { key: 'ENG-01', label: 'What specific customer requirement, change or concern was discussed in this interaction?' },
  { key: 'ENG-02', label: 'Who did you meet, and what is their role in the buying process?' },
  { key: 'ENG-03', label: 'What new information, feedback or evidence did the customer provide?' },
  { key: 'ENG-04', label: 'What was agreed as the next action, who is responsible, and when is it due?' },
];

// Memoized table row to prevent re-renders on parent state changes
const LeadTableRow = React.memo(
  ({
    lead,
    onEdit,
    onDelete,
    canDelete,
    onAssigned,
  }: {
    lead: Lead;
    onEdit: (lead: Lead) => void;
    onDelete: (id: string) => void;
    canDelete: boolean;
    onAssigned: () => void;
  }) => {
    const [showCommittee, setShowCommittee] = React.useState(false);
    return (
    <TableRow>
      <TableCell sx={{ fontWeight: 'bold' }}>
        {lead.firstName} {lead.lastName}
        <NoCommitteeChip buyingCommitteeCount={lead.buyingCommitteeCount} hasBuyingCommittee={lead.hasBuyingCommittee} />
      </TableCell>
      <TableCell>
        {(lead as any).owner ? `${(lead as any).owner.firstName || ''} ${(lead as any).owner.lastName || ''}`.trim() : '-'}
      </TableCell>
      <TableCell>{lead.email}</TableCell>
      <TableCell>{(lead as any).account?.name || lead.company || '-'}</TableCell>
      <TableCell>{lead.country || '-'}</TableCell>
      <TableCell>
        {((lead as any).account?.tier || (lead as any).tier) ? (
          <Chip
            label={(lead as any).account?.tier || (lead as any).tier}
            size="small"
            variant="outlined"
          />
        ) : '-'}
      </TableCell>
      <TableCell>{formatCurrency(lead.value)}</TableCell>
      <TableCell>
        <Chip
          label={statusDisplay[lead.status] || lead.status}
          color={statusColor[lead.status] || 'default'}
          size="small"
        />
      </TableCell>
      <TableCell>
        {(lead as any).productNames && (lead as any).productNames.length > 0
          ? (lead as any).productNames.join(', ')
          : lead.productName || '-'}
      </TableCell>
      <TableCell>{new Date(lead.createdAt).toLocaleDateString()}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        {/* One row of actions: they stay on one line so every row lines up. */}
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'nowrap', gap: 0.5 }}>
          <Button size="small" variant="text" onClick={() => onEdit(lead)}>
            Edit
          </Button>
          <Button size="small" variant="text" onClick={() => setShowCommittee(true)}>
            Buying Committee
          </Button>
          <AssignOwner
            module="leads"
            recordId={lead.id}
            currentOwnerId={(lead as any).ownerId}
            currentAssigneeIds={(lead as any).assigneeIds}
            onAssigned={onAssigned}
          />
          {canDelete && (
            <Button size="small" variant="text" color="error" onClick={() => onDelete(lead.id)}>
              Delete
            </Button>
          )}
        </Box>
      </TableCell>
      <BuyingCommitteeViewDialog
        open={showCommittee}
        onClose={() => setShowCommittee(false)}
        accountId={(lead as any).accountId || null}
        accountName={(lead as any).account?.name || lead.company}
      />
    </TableRow>
    );
  }
);
