import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Typography,
  Grid,
  Card,
  CardContent,
  Box,
  Chip,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Tooltip,
  Alert,
  LinearProgress,
  Stack,
  alpha,
} from '@mui/material';
import {
  Memory as CpuIcon,
  WarningAmber as WarningIcon,
  ShowChart as ChartIcon,
  CheckCircle as ResolvedIcon,
  Error as ActiveIcon,
  ContentCopy as CopyIcon,
  Check as CheckIcon,
  BugReport as BugIcon,
  AutoAwesome as AnomalyIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import AIDiagnosisCard from '../components/AIDiagnosisCard';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const StatCard = ({ title, value, subtitle, icon, color }) => (
  <Card
    sx={{
      height: '100%',
      position: 'relative',
      overflow: 'hidden',
      transition: 'transform 0.2s ease, border-color 0.2s ease',
      '&:hover': {
        transform: 'translateY(-3px)',
        borderColor: (theme) => alpha(theme.palette[color].main, 0.45),
      },
    }}
  >
    <Box
      sx={{
        position: 'absolute',
        top: -18,
        right: -18,
        opacity: 0.08,
        transform: 'scale(3.2)',
        color: `${color}.main`,
        pointerEvents: 'none',
      }}
    >
      {icon}
    </Box>
    <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
        <Box
          sx={{
            p: 1.1,
            borderRadius: 2.5,
            bgcolor: (theme) => alpha(theme.palette[color].main, 0.14),
            color: `${color}.main`,
            display: 'flex',
          }}
        >
          {icon}
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}
        >
          {title}
        </Typography>
      </Box>
      <Typography variant="h3" sx={{ fontWeight: 800, fontSize: { xs: '2rem', sm: '2.5rem' } }}>
        {value}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
          {subtitle}
        </Typography>
      )}
    </CardContent>
  </Card>
);

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState([]);
  const [resolveDialogOpen, setResolveDialogOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [postmortemNotes, setPostmortemNotes] = useState('');
  const [resolving, setResolving] = useState(false);
  const [stats, setStats] = useState({
    totalLogs24h: 0,
    errorCount24h: 0,
    errorRate: '0.00%',
    byLevel: {},
    byService: [],
    topErrors: [],
    timeline: [],
  });
  const [copiedKey, setCopiedKey] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [analyzingId, setAnalyzingId] = useState('');

  const loadTelemetry = useCallback(async () => {
    const [statsRes, incRes] = await Promise.all([
      fetch(`${BaseUrl}/api/logs/stats`, { credentials: 'include' }),
      fetch(`${BaseUrl}/api/incidents`, { credentials: 'include' }),
    ]);

    if (statsRes.ok) {
      const sData = await statsRes.json();
      if (sData?.success) {
        setStats({
          totalLogs24h: sData.totalLogs24h ?? 0,
          errorCount24h: sData.errorCount24h ?? 0,
          errorRate: sData.errorRate || '0.00%',
          byLevel: sData.byLevel || {},
          byService: sData.byService || [],
          topErrors: sData.topErrors || [],
          timeline: sData.timeline || [],
        });
      }
    }

    const incData = await incRes.json();
    if (!incRes.ok) {
      throw new Error(incData.message || 'Failed to load incidents');
    }
    setIncidents(incData.incidents || []);
  }, []);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setErrorMsg('');
    try {
      await loadTelemetry();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;

    loadTelemetry().catch((err) => {
      if (active) setErrorMsg(err.message);
    });

    const handleLiveAlert = (event) => {
      const incoming = event.detail;
      if (!incoming?.id) return;
      setIncidents((prev) =>
        prev.some((item) => item.id === incoming.id) ? prev : [incoming, ...prev]
      );
      loadTelemetry().catch(() => {});
    };

    window.addEventListener('sentinelx:new_alert', handleLiveAlert);

    const handleIncidentUpdate = (event) => {
      const patch = event.detail;
      if (!patch?.id) return;
      setIncidents((prev) =>
        prev.map((inc) => (inc.id === patch.id ? { ...inc, ...patch } : inc))
      );
    };
    window.addEventListener('sentinelx:incident_updated', handleIncidentUpdate);

    return () => {
      active = false;
      window.removeEventListener('sentinelx:new_alert', handleLiveAlert);
      window.removeEventListener('sentinelx:incident_updated', handleIncidentUpdate);
    };
  }, [loadTelemetry]);

  const handleDiagnoseIncident = async (incidentId) => {
    setAnalyzingId(incidentId);
    setErrorMsg('');
    try {
      const res = await fetch(
        `${BaseUrl}/api/incidents/${encodeURIComponent(incidentId)}/analyze`,
        { method: 'POST', credentials: 'include' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'AI diagnosis failed');
      setIncidents((prev) =>
        prev.map((inc) => (inc.id === incidentId ? data.incident : inc))
      );
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAnalyzingId('');
    }
  };

  const activeCount = incidents.filter((i) => i.status === 'active').length;
  const maxHourly = Math.max(1, ...stats.timeline.map((b) => b.count || 0));
  const maxServiceCount = Math.max(1, ...stats.byService.map((s) => s.count || 0));

  const handleCopyApiKey = () => {
    if (!user?.apiKey) return;
    navigator.clipboard?.writeText(user.apiKey).then(() => {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1500);
    });
  };

  const handleOpenResolve = (incident) => {
    setSelectedIncident(incident);
    setPostmortemNotes('');
    setResolveDialogOpen(true);
  };

  const handleConfirmResolve = async () => {
    if (!selectedIncident) return;
    setResolving(true);
    setErrorMsg('');

    try {
      const res = await fetch(
        `${BaseUrl}/api/incidents/${encodeURIComponent(selectedIncident.id)}/resolve`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ postmortem_notes: postmortemNotes.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to resolve incident');

      setIncidents((prev) =>
        prev.map((inc) => (inc.id === selectedIncident.id ? data.incident : inc))
      );
      setResolveDialogOpen(false);
      setSelectedIncident(null);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setResolving(false);
    }
  };

  const formatDateTime = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
  };

  const formatHour = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 3, md: 3.5 } }}>
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', md: 'flex-start' },
          gap: 2.5,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" gutterBottom>
            System Overview
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
            Live telemetry &amp; incident status for{' '}
            <strong>{user?.projectName || 'SentinelX'}</strong> &bull;{' '}
            <code style={{ wordBreak: 'break-all' }}>{user?.projectId || '—'}</code>
          </Typography>

          {user?.apiKey && (
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                px: 1.5,
                py: 0.6,
                borderRadius: 2.5,
                bgcolor: 'rgba(148, 163, 184, 0.08)',
                border: '1px solid',
                borderColor: 'divider',
                maxWidth: '100%',
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                SDK Key: <code>{user.apiKey}</code>
              </Typography>
              <Tooltip title={copiedKey ? 'Copied!' : 'Copy SDK API Key'}>
                <IconButton size="small" onClick={handleCopyApiKey}>
                  {copiedKey ? (
                    <CheckIcon fontSize="small" color="success" />
                  ) : (
                    <CopyIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </Box>
          )}
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center" justifyContent={{ xs: 'space-between', md: 'flex-end' }}>
          <Chip
            label={`Role: ${user?.role || 'engineer'}`}
            color={user?.role === 'admin' ? 'primary' : 'default'}
            variant="outlined"
            sx={{ textTransform: 'uppercase' }}
          />
          <Button
            variant="contained"
            startIcon={<RefreshIcon />}
            disabled={refreshing}
            onClick={handleManualRefresh}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
        </Stack>
      </Box>

      {/* Metrics Row */}
      <Grid container spacing={{ xs: 2, sm: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            title="Logs Ingested (24h)"
            value={stats.totalLogs24h.toLocaleString()}
            subtitle={`Info: ${stats.byLevel.info || 0} • Warn: ${stats.byLevel.warn || 0} • Error: ${stats.errorCount24h || 0}`}
            icon={<CpuIcon />}
            color="primary"
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <StatCard
            title="Active Incidents"
            value={activeCount.toString()}
            subtitle={`${incidents.length} total recorded incidents`}
            icon={<WarningIcon />}
            color="error"
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 12, md: 4 }}>
          <StatCard
            title="24h Error Rate"
            value={stats.errorRate}
            subtitle={`${stats.byService.length} reporting service(s)`}
            icon={<ChartIcon />}
            color="warning"
          />
        </Grid>
      </Grid>

      {errorMsg && (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {errorMsg}
        </Alert>
      )}

      {/* Telemetry Visualizations */}
      <Grid container spacing={{ xs: 2.5, md: 3 }}>
        <Grid size={{ xs: 12, lg: 5 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                24-Hour Ingestion Volume
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2.5 }}>
                Hourly log buckets from Elasticsearch aggregations
              </Typography>
              {stats.timeline.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 5, textAlign: 'center' }}>
                  No log activity in the last 24 hours.
                </Typography>
              ) : (
                <Box>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-end',
                      gap: { xs: '3px', sm: 0.6 },
                      height: 155,
                      pt: 1,
                      borderBottom: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    {stats.timeline.map((bucket) => {
                      const pct = Math.round(((bucket.count || 0) / maxHourly) * 100);
                      return (
                        <Tooltip
                          key={bucket.time}
                          title={`${formatHour(bucket.time)} — ${bucket.count} log(s)`}
                        >
                          <Box
                            sx={{
                              flex: 1,
                              height: `${Math.max(pct, bucket.count > 0 ? 7 : 3)}%`,
                              bgcolor: bucket.count > 0 ? 'primary.main' : 'rgba(148,163,184,0.12)',
                              borderRadius: '4px 4px 0 0',
                              transition: 'height 0.25s ease, background-color 0.2s',
                              '&:hover': { bgcolor: 'primary.light' },
                            }}
                          />
                        </Tooltip>
                      );
                    })}
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1.25 }}>
                    <Typography variant="caption" color="text.secondary">
                      {formatHour(stats.timeline[0]?.time)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatHour(stats.timeline[stats.timeline.length - 1]?.time)}
                    </Typography>
                  </Box>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6, lg: 3 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                Traffic by Service
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2.5 }}>
                Top logging microservices (24h)
              </Typography>
              {stats.byService.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 3 }}>
                  No service logs recorded yet.
                </Typography>
              ) : (
                <Stack spacing={1.75}>
                  {stats.byService.slice(0, 5).map((svc) => (
                    <Box key={svc.service}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 0.6 }}>
                        <Typography variant="caption" sx={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 600 }} noWrap>
                          {svc.service}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {svc.count}
                        </Typography>
                      </Box>
                      <LinearProgress
                        variant="determinate"
                        value={Math.round((svc.count / maxServiceCount) * 100)}
                        sx={{ height: 7, borderRadius: 99, bgcolor: 'rgba(148,163,184,0.12)' }}
                      />
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6, lg: 4 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                Top Recurring Errors
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2.5 }}>
                Most frequent error messages (24h)
              </Typography>
              {stats.topErrors.length === 0 ? (
                <Typography variant="body2" color="success.main" sx={{ py: 3 }}>
                  No error spikes recorded in the last 24h.
                </Typography>
              ) : (
                <Stack spacing={1.25}>
                  {stats.topErrors.map((errItem) => (
                    <Box
                      key={errItem.message}
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 1.25,
                        borderRadius: 2,
                        bgcolor: 'rgba(244, 63, 94, 0.08)',
                        border: '1px solid rgba(244, 63, 94, 0.22)',
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{
                          fontFamily: '"JetBrains Mono", monospace',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                        }}
                        title={errItem.message}
                      >
                        {errItem.message}
                      </Typography>
                      <Chip label={errItem.count} size="small" color="error" sx={{ flexShrink: 0 }} />
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Incidents Section */}
      <Box>
        <Typography variant="h5" sx={{ mb: 0.5 }}>
          Incidents Log
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          Live incidents triggered by Threshold Alert Rules and Kafka Anomaly Detection.
        </Typography>

        {incidents.length === 0 ? (
          <Card>
            <CardContent sx={{ py: 5, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                No incidents recorded yet. Create an alert rule in Alert Rules to start monitoring.
              </Typography>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Mobile / Tablet Stacked Cards */}
            <Stack spacing={2} sx={{ display: { xs: 'flex', md: 'none' } }}>
              {incidents.map((incident) => (
                <Card key={incident.id}>
                  <CardContent sx={{ p: 2.25, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <code style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{incident.id}</code>
                      {incident.status === 'active' ? (
                        <Chip icon={<ActiveIcon fontSize="small" />} label="Active" color="error" size="small" />
                      ) : (
                        <Chip icon={<ResolvedIcon fontSize="small" />} label="Resolved" color="success" size="small" variant="outlined" />
                      )}
                    </Box>

                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                          {incident.rule_name}
                        </Typography>
                        {incident.rule_type === 'anomaly' && (
                          <Chip icon={<AnomalyIcon fontSize="small" />} label="ANOMALY" size="small" color="secondary" variant="outlined" />
                        )}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                        {incident.target_service || 'All Services'} &bull; {formatDateTime(incident.triggered_at)}
                      </Typography>
                      {incident.trigger_message && (
                        <Typography variant="caption" color="error.light" sx={{ fontFamily: '"JetBrains Mono", monospace', display: 'block', mt: 0.75, wordBreak: 'break-word' }}>
                          {incident.trigger_message}
                        </Typography>
                      )}
                      <AIDiagnosisCard
                        incident={incident}
                        onDiagnose={handleDiagnoseIncident}
                        analyzing={analyzingId === incident.id}
                        compact
                      />
                    </Box>

                    {incident.status === 'resolved' ? (
                      <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: 'rgba(16, 185, 129, 0.08)' }}>
                        <Typography variant="caption" sx={{ color: 'success.light', fontWeight: 600, display: 'block' }}>
                          Resolved: {formatDateTime(incident.resolved_at)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {incident.postmortem_notes}
                        </Typography>
                      </Box>
                    ) : (
                      <Stack direction="row" spacing={1.5}>
                        <Button
                          fullWidth
                          variant="outlined"
                          color="primary"
                          startIcon={<BugIcon />}
                          onClick={() => navigate(`/rooms?incidentId=${encodeURIComponent(incident.id)}`)}
                        >
                          Debug
                        </Button>
                        <Button
                          fullWidth
                          variant="contained"
                          color="warning"
                          onClick={() => handleOpenResolve(incident)}
                        >
                          Resolve
                        </Button>
                      </Stack>
                    )}
                  </CardContent>
                </Card>
              ))}
            </Stack>

            {/* Desktop Spacious Table */}
            <TableContainer
              component={Paper}
              sx={{
                display: { xs: 'none', md: 'block' },
                borderRadius: 3.5,
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: 'background.paper',
              }}
            >
              <Table>
                <TableHead sx={{ bgcolor: 'rgba(148,163,184,0.05)' }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Incident ID</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Triggered Rule / Cause</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Triggered At</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Resolved At / Postmortem</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {incidents.map((incident) => (
                    <TableRow key={incident.id} hover>
                      <TableCell>
                        <code>{incident.id}</code>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 360 }}>
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.4 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {incident.rule_name}
                          </Typography>
                          {incident.rule_type === 'anomaly' && (
                            <Chip
                              icon={<AnomalyIcon fontSize="small" />}
                              label="ANOMALY"
                              size="small"
                              color="secondary"
                              variant="outlined"
                            />
                          )}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          <code>{incident.rule_id}</code>
                          {incident.target_service ? ` • ${incident.target_service}` : ''}
                        </Typography>
                        {incident.trigger_message && (
                          <Typography
                            variant="caption"
                            color="error.light"
                            sx={{ fontFamily: '"JetBrains Mono", monospace', display: 'block', mt: 0.4 }}
                          >
                            {incident.trigger_message}
                          </Typography>
                        )}
                        <AIDiagnosisCard
                          incident={incident}
                          onDiagnose={handleDiagnoseIncident}
                          analyzing={analyzingId === incident.id}
                          compact
                        />
                      </TableCell>
                      <TableCell>
                        {incident.status === 'active' ? (
                          <Chip icon={<ActiveIcon fontSize="small" />} label="Active" color="error" size="small" />
                        ) : (
                          <Chip icon={<ResolvedIcon fontSize="small" />} label="Resolved" color="success" size="small" variant="outlined" />
                        )}
                      </TableCell>
                      <TableCell sx={{ fontFamily: '"JetBrains Mono", monospace', fontSize: '0.8rem' }}>
                        {formatDateTime(incident.triggered_at)}
                      </TableCell>
                      <TableCell>
                        {incident.status === 'resolved' ? (
                          <Box>
                            <Typography variant="caption" sx={{ display: 'block', color: 'success.main', fontWeight: 600 }}>
                              Resolved: {formatDateTime(incident.resolved_at)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {incident.postmortem_notes}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            Pending resolution...
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {incident.status === 'active' ? (
                          <Stack direction="row" spacing={1.25} justifyContent="flex-end">
                            <Button
                              size="small"
                              variant="outlined"
                              color="primary"
                              startIcon={<BugIcon />}
                              onClick={() => navigate(`/rooms?incidentId=${encodeURIComponent(incident.id)}`)}
                            >
                              Debug
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="warning"
                              onClick={() => handleOpenResolve(incident)}
                            >
                              Resolve
                            </Button>
                          </Stack>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            Completed
                          </Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </Box>

      {/* Resolve Incident Dialog */}
      <Dialog open={resolveDialogOpen} onClose={() => setResolveDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          Resolve Incident: {selectedIncident?.id}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Provide resolution notes to update <code>postmortem_notes</code> and mark this incident resolved.
          </Typography>
          <TextField
            label="Postmortem Notes"
            multiline
            rows={4}
            fullWidth
            placeholder="Explain root cause and mitigation (e.g., patched pool exhaustion, restarted payment-service)..."
            value={postmortemNotes}
            onChange={(e) => setPostmortemNotes(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setResolveDialogOpen(false)} color="inherit">
            Cancel
          </Button>
          <Button variant="contained" color="success" disabled={resolving} onClick={handleConfirmResolve}>
            {resolving ? 'Saving...' : 'Mark Resolved'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
