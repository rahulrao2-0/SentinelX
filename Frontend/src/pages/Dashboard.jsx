import React, { useState, useEffect } from 'react';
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
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const StatCard = ({ title, value, icon, color }) => (
  <Card sx={{
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
    '&:hover': { transform: 'translateY(-2px)', transition: 'transform 0.2s' },
  }}>
    <Box sx={{
      position: 'absolute',
      top: -20,
      right: -20,
      opacity: 0.1,
      transform: 'scale(3)',
      color: color,
    }}>
      {icon}
    </Box>
    <CardContent sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
        <Box sx={{
          p: 1,
          borderRadius: 2,
          bgcolor: (theme) => alpha(theme.palette[color].main, 0.15),
          color: `${color}.main`,
          display: 'flex',
        }}>
          {icon}
        </Box>
        <Typography variant="subtitle2" color="text.secondary" sx={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {title}
        </Typography>
      </Box>
      <Typography variant="h3" sx={{ fontWeight: 800 }}>
        {value}
      </Typography>
    </CardContent>
  </Card>
);

export default function Dashboard() {
  const { user } = useAuth();
  const [incidents, setIncidents] = useState([]);
  const [resolveDialogOpen, setResolveDialogOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [postmortemNotes, setPostmortemNotes] = useState('');
  const [resolving, setResolving] = useState(false);
  const [stats, setStats] = useState({ totalLogs24h: 0, errorRate: '0.00%' });
  const [copiedKey, setCopiedKey] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;

    fetch(`${BaseUrl}/api/logs/stats`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success) {
          setStats({
            totalLogs24h: data.totalLogs24h ?? 0,
            errorRate: data.errorRate || '0.00%',
          });
        }
      })
      .catch(() => {});

    fetch(`${BaseUrl}/api/incidents`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.message || 'Failed to load incidents');
        setIncidents(data.incidents || []);
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message);
      });

    const handleLiveAlert = (event) => {
      const incoming = event.detail;
      if (!incoming?.id) return;
      setIncidents((prev) =>
        prev.some((item) => item.id === incoming.id) ? prev : [incoming, ...prev]
      );
    };

    window.addEventListener('sentinelx:new_alert', handleLiveAlert);

    return () => {
      active = false;
      window.removeEventListener('sentinelx:new_alert', handleLiveAlert);
    };
  }, []);

  const activeCount = incidents.filter((i) => i.status === 'active').length;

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

  return (
    <Box>
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" gutterBottom>
            System Overview
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Live telemetry & incident status for project: <strong>{user?.projectName || 'Local Mart'}</strong> (<code>{user?.projectId || 'proj_localmart_101'}</code>)
          </Typography>
          {user?.apiKey && (
            <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="caption" color="text.secondary">
                SDK API Key: <code>{user.apiKey}</code>
              </Typography>
              <Tooltip title={copiedKey ? 'Copied!' : 'Copy SDK API Key'}>
                <IconButton size="small" onClick={handleCopyApiKey}>
                  {copiedKey ? <CheckIcon fontSize="small" color="success" /> : <CopyIcon fontSize="small" />}
                </IconButton>
              </Tooltip>
            </Box>
          )}
        </Box>
        <Chip
          label={`Role: ${user?.role || 'engineer'}`}
          color={user?.role === 'admin' ? 'primary' : 'default'}
          sx={{ fontWeight: 600, textTransform: 'uppercase' }}
        />
      </Box>

      {/* Metrics Row */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={4}>
          <StatCard
            title="Logs Ingested (24h)"
            value={stats.totalLogs24h.toLocaleString()}
            icon={<CpuIcon />}
            color="primary"
          />
        </Grid>

        <Grid item xs={12} md={4}>
          <StatCard
            title="Active Incidents"
            value={activeCount.toString()}
            icon={<WarningIcon />}
            color="error"
          />
        </Grid>

        <Grid item xs={12} md={4}>
          <StatCard
            title="Avg Error Rate"
            value={stats.errorRate}
            icon={<ChartIcon />}
            color="warning"
          />
        </Grid>
      </Grid>

      {errorMsg && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
          {errorMsg}
        </Alert>
      )}

      {/* Incidents Section mapped to MySQL 'incidents' table */}
      <Box sx={{ mb: 2 }}>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          Incidents Log
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Live incidents triggered by Kafka Alert Checker and stored in <code>incidents</code>.
        </Typography>

        <TableContainer component={Paper} sx={{ borderRadius: 3, border: '1px solid', borderColor: 'divider' }}>
          <Table>
            <TableHead sx={{ bgcolor: 'rgba(255,255,255,0.02)' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Incident ID</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Triggered Rule</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Triggered At</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Resolved At / Postmortem</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {incidents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No incidents recorded yet. Create an alert rule in Alert Rules to start monitoring.
                  </TableCell>
                </TableRow>
              ) : (
                incidents.map((incident) => (
                  <TableRow key={incident.id} hover>
                    <TableCell>
                      <code>{incident.id}</code>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {incident.rule_name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        <code>{incident.rule_id}</code>
                        {incident.target_service ? ` • ${incident.target_service}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {incident.status === 'active' ? (
                        <Chip
                          icon={<ActiveIcon fontSize="small" />}
                          label="Active"
                          color="error"
                          size="small"
                          sx={{ fontWeight: 600 }}
                        />
                      ) : (
                        <Chip
                          icon={<ResolvedIcon fontSize="small" />}
                          label="Resolved"
                          color="success"
                          size="small"
                          variant="outlined"
                          sx={{ fontWeight: 600 }}
                        />
                      )}
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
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
                        <Button
                          size="small"
                          variant="outlined"
                          color="warning"
                          onClick={() => handleOpenResolve(incident)}
                        >
                          Resolve
                        </Button>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          Completed
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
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
            placeholder="Explain root cause and mitigation (e.g., patched pool exhaustion, rolled back v1.2.4)..."
            value={postmortemNotes}
            onChange={(e) => setPostmortemNotes(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setResolveDialogOpen(false)} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={resolving}
            onClick={handleConfirmResolve}
          >
            {resolving ? 'Saving...' : 'Mark Resolved'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
