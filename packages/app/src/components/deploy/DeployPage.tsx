import { useState, useCallback, useMemo } from 'react';
import {
  makeStyles,
  Theme,
  Grid,
  Paper,
  Typography,
  TextField,
  Button,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Snackbar,
  IconButton,
  InputAdornment,
  Tooltip,
} from '@material-ui/core';
import CloseIcon from '@material-ui/icons/Close';
import EditIcon from '@material-ui/icons/Edit';
import UndoIcon from '@material-ui/icons/Undo';
import {
  Content,
  Header,
  Page,
  InfoCard,
} from '@backstage/core-components';

// ── Configurable repository list ────────────────────────────────────────
export interface RepoConfig {
  id: string;
  name: string;
  repo: string;
  defaultBranch: string;
  environments: string[];
}

const REPOS: RepoConfig[] = [
  {
    id: 'frontend',
    name: 'Frontend App',
    repo: 'feefo/frontend-app',
    defaultBranch: 'main',
    environments: ['dev', 'staging', 'production'],
  },
  {
    id: 'backend-api',
    name: 'Backend API',
    repo: 'feefo/backend-api',
    defaultBranch: 'main',
    environments: ['dev', 'staging', 'production'],
  },
  {
    id: 'data-service',
    name: 'Data Service',
    repo: 'feefo/data-service',
    defaultBranch: 'main',
    environments: ['dev', 'staging', 'production'],
  },
  {
    id: 'auth-service',
    name: 'Auth Service',
    repo: 'feefo/auth-service',
    defaultBranch: 'main',
    environments: ['dev', 'staging'],
  },
  {
    id: 'notification-service',
    name: 'Notification Service',
    repo: 'feefo/notification-service',
    defaultBranch: 'develop',
    environments: ['dev', 'staging', 'production'],
  },
];

// Derive unique environments from all repos
const ALL_ENVIRONMENTS = Array.from(
  new Set(REPOS.flatMap(r => r.environments)),
);

// ── Types ───────────────────────────────────────────────────────────────
type DeploymentStatus = 'success' | 'failed' | 'in_progress' | 'pending';

interface Deployment {
  id: string;
  repo: string;
  repoName: string;
  branch: string;
  environment: string;
  status: DeploymentStatus;
  triggeredBy: string;
  timestamp: string;
}

// Per-repo state tracked in the table
interface RepoSelection {
  selected: boolean;
  branchOverride: string; // empty = use global branch
  editing: boolean; // is the override field visible
}

// ── Styles ──────────────────────────────────────────────────────────────
const useStyles = makeStyles((theme: Theme) => ({
  formField: {
    marginBottom: theme.spacing(2.5),
  },
  stepLabel: {
    fontWeight: 600,
    marginBottom: theme.spacing(1),
    color: theme.palette.text.secondary,
    fontSize: '0.75rem',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
  deployButton: {
    marginTop: theme.spacing(2),
  },
  statusChip: {
    fontWeight: 600,
  },
  success: {
    backgroundColor: '#4caf50',
    color: '#fff',
  },
  failed: {
    backgroundColor: '#f44336',
    color: '#fff',
  },
  in_progress: {
    backgroundColor: '#ff9800',
    color: '#fff',
  },
  pending: {
    backgroundColor: '#9e9e9e',
    color: '#fff',
  },
  historySection: {
    marginTop: theme.spacing(3),
  },
  repoInfo: {
    color: theme.palette.text.secondary,
    fontSize: '0.8rem',
  },
  overrideField: {
    minWidth: 200,
  },
  overrideChip: {
    marginLeft: theme.spacing(1),
    fontWeight: 600,
    backgroundColor: theme.palette.warning.light,
    color: theme.palette.warning.contrastText,
  },
  branchCell: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  summaryList: {
    margin: 0,
    paddingLeft: theme.spacing(2),
    '& li': {
      marginBottom: theme.spacing(0.5),
    },
  },
  disabledRow: {
    opacity: 0.45,
  },
  selectAllCell: {
    paddingTop: theme.spacing(0.5),
    paddingBottom: theme.spacing(0.5),
  },
}));

// ── Seed data ───────────────────────────────────────────────────────────
const INITIAL_DEPLOYMENTS: Deployment[] = [
  {
    id: '1',
    repo: 'feefo/frontend-app',
    repoName: 'Frontend App',
    branch: 'main',
    environment: 'production',
    status: 'success',
    triggeredBy: 'guest',
    timestamp: new Date(Date.now() - 3_600_000).toISOString(),
  },
  {
    id: '2',
    repo: 'feefo/backend-api',
    repoName: 'Backend API',
    branch: 'feature/auth-refactor',
    environment: 'staging',
    status: 'in_progress',
    triggeredBy: 'guest',
    timestamp: new Date(Date.now() - 1_800_000).toISOString(),
  },
  {
    id: '3',
    repo: 'feefo/data-service',
    repoName: 'Data Service',
    branch: 'hotfix/db-connection',
    environment: 'dev',
    status: 'failed',
    triggeredBy: 'guest',
    timestamp: new Date(Date.now() - 7_200_000).toISOString(),
  },
];

// ── Helpers ─────────────────────────────────────────────────────────────
const statusLabel = (s: DeploymentStatus) =>
  ({
    success: 'Success',
    failed: 'Failed',
    in_progress: 'In Progress',
    pending: 'Pending',
  }[s]);

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Component ───────────────────────────────────────────────────────────
export const DeployPage = () => {
  const classes = useStyles();

  // Step 1: Environment
  const [environment, setEnvironment] = useState('');

  // Step 2: Global branch
  const [globalBranch, setGlobalBranch] = useState('main');

  // Step 3: Per-repo selections (keyed by repo id)
  const [repoSelections, setRepoSelections] = useState<
    Record<string, RepoSelection>
  >({});

  // UI state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [snackOpen, setSnackOpen] = useState(false);
  const [snackMessage, setSnackMessage] = useState('');
  const [deployments, setDeployments] =
    useState<Deployment[]>(INITIAL_DEPLOYMENTS);

  // Repos filtered to selected environment
  const filteredRepos = useMemo(
    () =>
      environment
        ? REPOS.filter(r => r.environments.includes(environment))
        : [],
    [environment],
  );

  // ── Environment change handler ──────────────────────────────────────
  const handleEnvironmentChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const env = e.target.value;
      setEnvironment(env);
      // Reset per-repo selections — all selected by default, no overrides
      const repos = REPOS.filter(r => r.environments.includes(env));
      const initial: Record<string, RepoSelection> = {};
      for (const repo of repos) {
        initial[repo.id] = {
          selected: true,
          branchOverride: '',
          editing: false,
        };
      }
      setRepoSelections(initial);
    },
    [],
  );

  // ── Per-repo handlers ───────────────────────────────────────────────
  const toggleRepo = useCallback((repoId: string) => {
    setRepoSelections(prev => ({
      ...prev,
      [repoId]: { ...prev[repoId], selected: !prev[repoId]?.selected },
    }));
  }, []);

  const toggleAllRepos = useCallback(() => {
    setRepoSelections(prev => {
      const allSelected = Object.values(prev).every(s => s.selected);
      const next: Record<string, RepoSelection> = {};
      for (const [id, sel] of Object.entries(prev)) {
        next[id] = { ...sel, selected: !allSelected };
      }
      return next;
    });
  }, []);

  const toggleOverrideEditing = useCallback((repoId: string) => {
    setRepoSelections(prev => {
      const current = prev[repoId];
      if (current.editing) {
        // Closing: clear the override
        return {
          ...prev,
          [repoId]: { ...current, editing: false, branchOverride: '' },
        };
      }
      return {
        ...prev,
        [repoId]: { ...current, editing: true },
      };
    });
  }, []);

  const setOverride = useCallback((repoId: string, value: string) => {
    setRepoSelections(prev => ({
      ...prev,
      [repoId]: { ...prev[repoId], branchOverride: value },
    }));
  }, []);

  // Effective branch for a repo
  const effectiveBranch = useCallback(
    (repoId: string) => {
      const sel = repoSelections[repoId];
      if (sel?.branchOverride?.trim()) return sel.branchOverride.trim();
      return globalBranch.trim() || 'main';
    },
    [repoSelections, globalBranch],
  );

  // Selected repos ready to deploy
  const selectedRepos = useMemo(
    () => filteredRepos.filter(r => repoSelections[r.id]?.selected),
    [filteredRepos, repoSelections],
  );

  const canDeploy =
    environment && globalBranch.trim() && selectedRepos.length > 0;

  // ── Deploy flow ─────────────────────────────────────────────────────
  const handleDeploy = useCallback(() => setConfirmOpen(true), []);
  const handleCancel = useCallback(() => setConfirmOpen(false), []);

  const handleConfirm = useCallback(() => {
    const newDeployments: Deployment[] = selectedRepos.map(repo => ({
      id: crypto.randomUUID(),
      repo: repo.repo,
      repoName: repo.name,
      branch: effectiveBranch(repo.id),
      environment,
      status: 'pending' as const,
      triggeredBy: 'guest',
      timestamp: new Date().toISOString(),
    }));

    setDeployments(prev => [...newDeployments, ...prev]);
    setConfirmOpen(false);
    setSnackMessage(
      `Triggered ${newDeployments.length} deployment${newDeployments.length > 1 ? 's' : ''} to ${environment}`,
    );
    setSnackOpen(true);

    // Simulate progress for each deployment
    for (const dep of newDeployments) {
      setTimeout(() => {
        setDeployments(prev =>
          prev.map(d =>
            d.id === dep.id ? { ...d, status: 'in_progress' } : d,
          ),
        );
      }, 2_000 + Math.random() * 1_000);

      setTimeout(() => {
        setDeployments(prev =>
          prev.map(d =>
            d.id === dep.id ? { ...d, status: 'success' } : d,
          ),
        );
      }, 5_000 + Math.random() * 3_000);
    }
  }, [selectedRepos, effectiveBranch, environment]);

  // ── Derived UI state ────────────────────────────────────────────────
  const allSelected =
    filteredRepos.length > 0 &&
    filteredRepos.every(r => repoSelections[r.id]?.selected);
  const someSelected =
    filteredRepos.some(r => repoSelections[r.id]?.selected) && !allSelected;

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <Page themeId="tool">
      <Header
        title="Deploy"
        subtitle="Select an environment and branch, then choose which repositories to deploy"
      />
      <Content>
        <Grid container spacing={3}>
          {/* ── Controls: environment + global branch ────────────── */}
          <Grid item xs={12} md={4}>
            <InfoCard title="Configuration">
              <Grid container spacing={2} style={{ padding: 16 }}>
                {/* Step 1: Environment */}
                <Grid item xs={12}>
                  <Typography className={classes.stepLabel}>
                    1. Environment
                  </Typography>
                  <TextField
                    select
                    fullWidth
                    label="Environment"
                    variant="outlined"
                    value={environment}
                    onChange={handleEnvironmentChange}
                    helperText="Repos are filtered to this environment"
                  >
                    {ALL_ENVIRONMENTS.map(env => (
                      <MenuItem key={env} value={env}>
                        {capitalize(env)}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>

                {/* Step 2: Global branch */}
                <Grid item xs={12}>
                  <Typography className={classes.stepLabel}>
                    2. Branch
                  </Typography>
                  <TextField
                    fullWidth
                    label="Global branch"
                    variant="outlined"
                    value={globalBranch}
                    onChange={e => setGlobalBranch(e.target.value)}
                    disabled={!environment}
                    helperText="Applied to all repos unless overridden"
                  />
                </Grid>

                {/* Deploy button */}
                <Grid item xs={12}>
                  <Button
                    className={classes.deployButton}
                    variant="contained"
                    color="primary"
                    size="large"
                    fullWidth
                    disabled={!canDeploy}
                    onClick={handleDeploy}
                  >
                    Deploy {selectedRepos.length > 0 ? `(${selectedRepos.length} repo${selectedRepos.length > 1 ? 's' : ''})` : ''}
                  </Button>
                </Grid>
              </Grid>
            </InfoCard>
          </Grid>

          {/* ── Repo table ───────────────────────────────────────── */}
          <Grid item xs={12} md={8}>
            <InfoCard
              title={
                environment
                  ? `Repositories — ${capitalize(environment)}`
                  : 'Repositories'
              }
              subheader={
                environment
                  ? `${filteredRepos.length} repo${filteredRepos.length !== 1 ? 's' : ''} available, ${selectedRepos.length} selected`
                  : 'Select an environment to see available repositories'
              }
            >
              {environment && filteredRepos.length > 0 ? (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell padding="checkbox" className={classes.selectAllCell}>
                          <Checkbox
                            indeterminate={someSelected}
                            checked={allSelected}
                            onChange={toggleAllRepos}
                            inputProps={{ 'aria-label': 'select all repos' }}
                          />
                        </TableCell>
                        <TableCell>Repository</TableCell>
                        <TableCell>Branch</TableCell>
                        <TableCell align="center">Override</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredRepos.map(repo => {
                        const sel = repoSelections[repo.id];
                        const isSelected = sel?.selected ?? false;
                        const hasOverride = Boolean(
                          sel?.branchOverride?.trim(),
                        );
                        const branch = effectiveBranch(repo.id);

                        return (
                          <TableRow
                            key={repo.id}
                            hover
                            className={
                              isSelected ? undefined : classes.disabledRow
                            }
                          >
                            <TableCell padding="checkbox">
                              <Checkbox
                                checked={isSelected}
                                onChange={() => toggleRepo(repo.id)}
                                inputProps={{
                                  'aria-label': `select ${repo.name}`,
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">
                                {repo.name}
                              </Typography>
                              <Typography className={classes.repoInfo}>
                                {repo.repo}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <div className={classes.branchCell}>
                                {sel?.editing ? (
                                  <TextField
                                    className={classes.overrideField}
                                    size="small"
                                    variant="outlined"
                                    placeholder={globalBranch || 'main'}
                                    value={sel.branchOverride}
                                    onChange={e =>
                                      setOverride(repo.id, e.target.value)
                                    }
                                    InputProps={{
                                      endAdornment: (
                                        <InputAdornment position="end">
                                          <Tooltip title="Remove override">
                                            <IconButton
                                              size="small"
                                              onClick={() =>
                                                toggleOverrideEditing(repo.id)
                                              }
                                            >
                                              <UndoIcon fontSize="small" />
                                            </IconButton>
                                          </Tooltip>
                                        </InputAdornment>
                                      ),
                                    }}
                                  />
                                ) : (
                                  <>
                                    <Typography variant="body2">
                                      {branch}
                                    </Typography>
                                    {hasOverride && (
                                      <Chip
                                        label="override"
                                        size="small"
                                        className={classes.overrideChip}
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                            </TableCell>
                            <TableCell align="center">
                              {!sel?.editing ? (
                                <Tooltip title="Override branch for this repo">
                                  <IconButton
                                    size="small"
                                    onClick={() =>
                                      toggleOverrideEditing(repo.id)
                                    }
                                  >
                                    <EditIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Typography
                  variant="body2"
                  color="textSecondary"
                  style={{ padding: 24 }}
                >
                  {environment
                    ? 'No repositories are configured for this environment.'
                    : 'Select an environment from the left panel to get started.'}
                </Typography>
              )}
            </InfoCard>
          </Grid>

          {/* ── Deployment history ────────────────────────────────── */}
          <Grid item xs={12} className={classes.historySection}>
            <InfoCard title="Deployment History">
              <TableContainer component={Paper}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Repository</TableCell>
                      <TableCell>Branch</TableCell>
                      <TableCell>Environment</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Triggered By</TableCell>
                      <TableCell>Time</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {deployments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} align="center">
                          <Typography variant="body2" color="textSecondary">
                            No deployments yet. Trigger your first deployment
                            above.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      deployments.map(dep => (
                        <TableRow key={dep.id}>
                          <TableCell>
                            <Typography variant="body2">
                              {dep.repoName}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="textSecondary"
                            >
                              {dep.repo}
                            </Typography>
                          </TableCell>
                          <TableCell>{dep.branch}</TableCell>
                          <TableCell>
                            <Chip
                              label={dep.environment}
                              size="small"
                              variant="outlined"
                            />
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={statusLabel(dep.status)}
                              size="small"
                              className={`${classes.statusChip} ${
                                classes[dep.status]
                              }`}
                            />
                          </TableCell>
                          <TableCell>{dep.triggeredBy}</TableCell>
                          <TableCell>{formatTime(dep.timestamp)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </InfoCard>
          </Grid>
        </Grid>

        {/* ── Confirmation dialog ──────────────────────────────────── */}
        <Dialog open={confirmOpen} onClose={handleCancel} maxWidth="sm" fullWidth>
          <DialogTitle>Confirm Deployment</DialogTitle>
          <DialogContent>
            <DialogContentText component="div">
              <Typography gutterBottom>
                Deploying <strong>{selectedRepos.length}</strong> repo
                {selectedRepos.length > 1 ? 's' : ''} to{' '}
                <strong>{capitalize(environment)}</strong>:
              </Typography>
              <ul className={classes.summaryList}>
                {selectedRepos.map(repo => {
                  const branch = effectiveBranch(repo.id);
                  const hasOverride = Boolean(
                    repoSelections[repo.id]?.branchOverride?.trim(),
                  );
                  return (
                    <li key={repo.id}>
                      <strong>{repo.name}</strong> &mdash; {branch}
                      {hasOverride ? ' (override)' : ''}
                    </li>
                  );
                })}
              </ul>
              {environment === 'production' && (
                <Typography
                  color="error"
                  variant="body2"
                  style={{ marginTop: 12 }}
                >
                  <strong>Warning:</strong> You are deploying to production.
                  Please make sure all checks have passed.
                </Typography>
              )}
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleCancel} color="default">
              Cancel
            </Button>
            <Button
              onClick={handleConfirm}
              color="primary"
              variant="contained"
            >
              Confirm Deploy
            </Button>
          </DialogActions>
        </Dialog>

        {/* ── Success snackbar ─────────────────────────────────────── */}
        <Snackbar
          open={snackOpen}
          autoHideDuration={5000}
          onClose={() => setSnackOpen(false)}
          message={snackMessage}
          action={
            <IconButton
              size="small"
              color="inherit"
              onClick={() => setSnackOpen(false)}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          }
        />
      </Content>
    </Page>
  );
};
