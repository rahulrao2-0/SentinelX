import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  Grid,
  Chip,
  Switch,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  FormControl,
  InputLabel,
  Select,
  Alert,
  IconButton,
  CircularProgress,
  Stack,
  alpha,
} from '@mui/material';
import {
  Add as AddIcon,
  Code as CodeIcon,
  NotificationsActive,
  Delete as DeleteIcon,
  Link as WebhookIcon,
  AutoAwesome as AnomalyIcon,
} from '@mui/icons-material';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default function Alerts() {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [openDialog, setOpenDialog] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [targetService, setTargetService] = useState('');
  const [logLevel, setLogLevel] = useState('error');
  const [thresholdCount, setThresholdCount] = useState(5);
  const [timeWindowMinutes, setTimeWindowMinutes] = useState(1);
  const [webhookUrl, setWebhookUrl] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`${BaseUrl}/api/alerts`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.message || 'Failed to load alert rules');
        setRules(data.rules || []);
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async (id) => {
    setErrorMsg('');
    try {
      const res = await fetch(`${BaseUrl}/api/alerts/${encodeURIComponent(id)}/toggle`, {
        method: 'PATCH',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to toggle rule');

      setRules((prev) =>
        prev.map((r) => (r.id === id ? { ...r, is_active: data.is_active } : r))
      );
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteRule = async (id) => {
    setErrorMsg('');
    try {
      const res = await fetch(`${BaseUrl}/api/alerts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to delete rule');

      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      const res = await fetch(`${BaseUrl}/api/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          target_service: targetService.trim() || null,
          log_level: logLevel,
          threshold_count: Number(thresholdCount),
          time_window_minutes: Number(timeWindowMinutes),
          webhook_url: webhookUrl.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to create alert rule');

      setRules((prev) => [data.rule, ...prev]);
      setOpenDialog(false);
      setName('');
      setTargetService('');
      setLogLevel('error');
      setThresholdCount(5);
      setTimeWindowMinutes(1);
      setWebhookUrl('');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const getColorByLevel = (level) => {
    if (level === 'error') return 'error';
    if (level === 'warn') return 'warning';
    return 'info';
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', sm: 'center' },
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h4" gutterBottom>
            Alert Rules
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Real-time Kafka + Redis threshold triggers backed by <code>alert_rules</code> in MySQL.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setOpenDialog(true)}
          sx={{ py: 1.15, px: 3, alignSelf: { xs: 'stretch', sm: 'auto' } }}
        >
          Create Rule
        </Button>
      </Box>

      {errorMsg && (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {errorMsg}
        </Alert>
      )}

      <Card sx={{ borderLeft: '4px solid', borderLeftColor: 'secondary.main' }}>
        <CardContent sx={{ p: { xs: 2, sm: 2.5 }, display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ p: 1, borderRadius: 2, bgcolor: (theme) => alpha(theme.palette.secondary.main, 0.14), color: 'secondary.light', display: 'flex' }}>
              <AnomalyIcon fontSize="small" />
            </Box>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Auto Anomaly Spike Detector (Built-In)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Monitors every service independently in Kafka (Median/MAD Z-score baseline) without manual rules. Fires when errors/min &ge; max(5, 2&times; median).
              </Typography>
            </Box>
          </Stack>
          <Chip label="ACTIVE PER SERVICE" size="small" color="secondary" variant="outlined" />
        </CardContent>
      </Card>

      {loading ? (
        <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : rules.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 2.5 }}>
          No alert rules configured yet. Click <strong>Create Rule</strong> to monitor errors automatically.
        </Alert>
      ) : (
        <Grid container spacing={{ xs: 2.5, md: 3 }}>
          {rules.map((rule) => {
            const color = getColorByLevel(rule.log_level);
            return (
              <Grid size={{ xs: 12, md: 6, lg: 4 }} key={rule.id}>
                <Card
                  sx={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                    borderTop: '4px solid',
                    borderTopColor: rule.is_active ? `${color}.main` : 'divider',
                    opacity: rule.is_active ? 1 : 0.65,
                    '&:hover': {
                      transform: 'translateY(-3px)',
                      boxShadow: '0 12px 28px rgba(2,6,23,0.6)',
                    },
                  }}
                >
                  <CardContent sx={{ flexGrow: 1, p: { xs: 2.5, sm: 3 }, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1.5 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                        <Box
                          sx={{
                            p: 1.1,
                            borderRadius: 2.5,
                            bgcolor: (theme) => alpha(theme.palette[color].main, 0.14),
                            color: `${color}.main`,
                            display: 'flex',
                            flexShrink: 0,
                          }}
                        >
                          <NotificationsActive fontSize="small" />
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="h6" sx={{ lineHeight: 1.25 }} noWrap>
                            {rule.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            ID: <code>{rule.id}</code>
                          </Typography>
                        </Box>
                      </Box>

                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
                        <Switch
                          checked={Boolean(rule.is_active)}
                          onChange={() => handleToggle(rule.id)}
                          color="primary"
                        />
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => handleDeleteRule(rule.id)}
                          title="Delete Rule"
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Box>

                    <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 1 }}>
                      <Chip
                        icon={<CodeIcon fontSize="small" />}
                        label={rule.target_service || 'All Services'}
                        size="small"
                        sx={{ bgcolor: 'rgba(148,163,184,0.1)', fontFamily: '"JetBrains Mono", monospace' }}
                      />
                      <Chip
                        label={`Level: ${rule.log_level}`}
                        size="small"
                        color={color}
                        variant="outlined"
                      />
                      {rule.webhook_url && (
                        <Chip
                          icon={<WebhookIcon fontSize="small" />}
                          label="Webhook"
                          size="small"
                          color="secondary"
                          variant="outlined"
                        />
                      )}
                    </Stack>

                    <Divider />

                    <Box>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, display: 'block', mb: 1 }}
                      >
                        Trigger Condition
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          fontFamily: '"JetBrains Mono", monospace',
                          bgcolor: 'rgba(6,13,24,0.65)',
                          p: 1.5,
                          borderRadius: 2.5,
                          border: '1px solid',
                          borderColor: 'divider',
                          color: rule.is_active ? 'primary.light' : 'text.disabled',
                        }}
                      >
                        IF count &gt;= {rule.threshold_count} in {rule.time_window_minutes} min window
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Create Rule Modal */}
      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          Create New Alert Rule
        </DialogTitle>
        <form onSubmit={handleCreateRule}>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2.25, pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Triggers live dashboard alerts and optional Discord/Slack notifications when breached.
            </Typography>

            <TextField
              label="Rule Name"
              placeholder="e.g., High Error Rate"
              required
              fullWidth
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <TextField
              label="Target Service (Optional)"
              placeholder="e.g., payment-service (Leave empty for All Services)"
              helperText="Specific microservice name or empty to watch all services"
              fullWidth
              value={targetService}
              onChange={(e) => setTargetService(e.target.value)}
            />

            <FormControl fullWidth>
              <InputLabel>Log Level</InputLabel>
              <Select
                value={logLevel}
                label="Log Level"
                onChange={(e) => setLogLevel(e.target.value)}
              >
                <MenuItem value="error">error</MenuItem>
                <MenuItem value="warn">warn</MenuItem>
                <MenuItem value="info">info</MenuItem>
              </Select>
            </FormControl>

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Threshold Count"
                  type="number"
                  inputProps={{ min: 1 }}
                  required
                  fullWidth
                  value={thresholdCount}
                  onChange={(e) => setThresholdCount(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  label="Time Window (Minutes)"
                  type="number"
                  inputProps={{ min: 1 }}
                  required
                  fullWidth
                  value={timeWindowMinutes}
                  onChange={(e) => setTimeWindowMinutes(e.target.value)}
                />
              </Grid>
            </Grid>

            <TextField
              label="Discord / Slack Webhook URL (Optional)"
              placeholder="https://discord.com/api/webhooks/... or https://hooks.slack.com/services/..."
              helperText="Sends an instant push notification when this alert triggers"
              fullWidth
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </DialogContent>
          <DialogActions sx={{ p: 2.5, gap: 1 }}>
            <Button onClick={() => setOpenDialog(false)} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Rule'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
