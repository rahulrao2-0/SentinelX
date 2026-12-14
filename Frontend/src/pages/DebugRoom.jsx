import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Box,
  Typography,
  Grid,
  Paper,
  TextField,
  IconButton,
  Chip,
  Button,
  Stack,
  FormControl,
  Select,
  MenuItem,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Alert,
  alpha,
} from '@mui/material';
import {
  Send as SendIcon,
  FiberManualRecord as LiveIcon,
  CheckCircle as ResolveIcon,
  PushPin as PinIcon,
  Pause as PauseIcon,
  PlayArrow as PlayIcon,
  DeleteSweep as ClearIcon,
  Close as CloseIcon,
} from '@mui/icons-material';
import { useAuth } from '../context/AuthContext';
import AIDiagnosisCard from '../components/AIDiagnosisCard';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const toTerminalEntry = (logData) => ({
  id: logData.id || Math.random().toString(36).substring(2, 10),
  timestamp: logData.timestamp || logData.receivedAt || new Date().toISOString(),
  service: logData.service || 'unknown-service',
  level: (logData.level || 'info').toLowerCase(),
  traceId: logData.traceId || null,
  message: logData.message || '',
});

const formatTime = (isoString) => {
  const d = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const time = d.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const ms = d.getMilliseconds().toString().padStart(3, '0');
  return `${time}.${ms}`;
};

export default function DebugRoom() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedIncidentId = searchParams.get('incidentId') || '';

  const [incidents, setIncidents] = useState([]);
  const [liveLogs, setLiveLogs] = useState([]);
  const [levelFilter, setLevelFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [textFilter, setTextFilter] = useState('');
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState(false);

  const [pins, setPins] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');

  const [resolveOpen, setResolveOpen] = useState(false);
  const [postmortemNotes, setPostmortemNotes] = useState('');
  const [resolving, setResolving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionError, setActionError] = useState('');

  const socketRef = useRef(null);
  const logQueue = useRef([]);
  const logEndRef = useRef(null);
  const chatEndRef = useRef(null);

  const activeIncidents = useMemo(
    () => incidents.filter((inc) => inc.status === 'active'),
    [incidents]
  );

  const currentIncident = useMemo(() => {
    if (selectedIncidentId) {
      return incidents.find((inc) => inc.id === selectedIncidentId) || null;
    }
    return activeIncidents[0] || incidents[0] || null;
  }, [incidents, activeIncidents, selectedIncidentId]);

  const availableServices = useMemo(() => {
    const set = new Set(liveLogs.map((l) => l.service).filter(Boolean));
    return Array.from(set).sort();
  }, [liveLogs]);

  const visibleLogs = useMemo(() => {
    const q = textFilter.trim().toLowerCase();
    return liveLogs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (serviceFilter !== 'all' && entry.service !== serviceFilter) return false;
      if (q) {
        const hay = `${entry.service} ${entry.message} ${entry.traceId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [liveLogs, levelFilter, serviceFilter, textFilter]);

  useEffect(() => {
    let active = true;

    Promise.all([
      fetch(`${BaseUrl}/api/incidents`, { credentials: 'include' }),
      fetch(`${BaseUrl}/api/logs/search?size=40&fresh=1`, { credentials: 'include' }),
    ])
      .then(async ([incRes, logsRes]) => {
        const incData = incRes.ok ? await incRes.json() : {};
        const logsData = logsRes.ok ? await logsRes.json() : {};
        if (!active) return;

        setIncidents(incData.incidents || []);
        const recent = (logsData.logs || []).slice().reverse().map(toTerminalEntry);
        setLiveLogs(recent);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let timeoutId;
    const renderLoop = () => {
      const qLen = logQueue.current.length;
      if (qLen > 0) {
        let delay = 40;
        let batchSize = 2;
        if (qLen > 500) {
          delay = 10;
          batchSize = 10;
        }
        const nextBatch = logQueue.current.splice(0, batchSize);
        setLiveLogs((prev) => [...prev, ...nextBatch].slice(-250));
        timeoutId = setTimeout(renderLoop, delay);
      } else {
        timeoutId = setTimeout(renderLoop, 100);
      }
    };

    renderLoop();
    return () => clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!paused) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleLogs, paused]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    const socket = io(BaseUrl, { withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('debug:request_history');
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('connect_error', (err) => {
      setConnected(false);
      logQueue.current.push(
        toTerminalEntry({
          service: 'socket.io',
          level: 'error',
          message: `Live stream connection error: ${err.message}`,
        })
      );
    });

    socket.on('new_log', (logData) => {
      logQueue.current.push(toTerminalEntry(logData));
    });

    socket.on('new_alert', (incident) => {
      setIncidents((prev) =>
        prev.some((i) => i.id === incident.id) ? prev : [incident, ...prev]
      );
    });

    socket.on('incident_updated', (patch) => {
      if (!patch?.id) return;
      setIncidents((prev) =>
        prev.map((inc) => (inc.id === patch.id ? { ...inc, ...patch } : inc))
      );
    });

    socket.on('debug_history', (history) => {
      if (Array.isArray(history?.messages)) setChatMessages(history.messages);
      if (Array.isArray(history?.pins)) setPins(history.pins);
    });

    socket.on('debug_message', (msg) => {
      setChatMessages((prev) =>
        prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
      );
    });

    socket.on('debug_pinned', (pin) => {
      setPins((prev) => (prev.some((p) => p.id === pin.id) ? prev : [pin, ...prev]));
    });

    socket.on('debug_unpinned', ({ id }) => {
      setPins((prev) => prev.filter((p) => p.id !== id));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const handleSendChat = (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !socketRef.current) return;
    socketRef.current.emit('debug:send_message', { text });
    setChatInput('');
  };

  const handlePinLog = (entry) => {
    if (!socketRef.current) return;
    socketRef.current.emit('debug:pin_log', {
      service: entry.service,
      level: entry.level,
      text: entry.message,
      traceId: entry.traceId,
    });
  };

  const handleUnpin = (id) => {
    socketRef.current?.emit('debug:unpin_log', { id });
  };

  const handleDiagnoseIncident = async (incidentId) => {
    setAnalyzing(true);
    setActionError('');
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
      setActionError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmResolve = async () => {
    if (!currentIncident) return;
    setResolving(true);
    setActionError('');
    try {
      const res = await fetch(
        `${BaseUrl}/api/incidents/${encodeURIComponent(currentIncident.id)}/resolve`,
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
        prev.map((inc) => (inc.id === currentIncident.id ? data.incident : inc))
      );
      setResolveOpen(false);
      setPostmortemNotes('');
    } catch (err) {
      setActionError(err.message);
    } finally {
      setResolving(false);
    }
  };

  const levelColorHex = (level) => {
    if (level === 'error') return '#fda4af';
    if (level === 'warn') return '#fcd34d';
    return '#cbd5e1';
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
        minHeight: { lg: 'calc(100dvh - 120px)' },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', lg: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', lg: 'center' },
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5, gap: 1 }}>
            <Typography variant="h5" sx={{ wordBreak: 'break-word' }}>
              {currentIncident
                ? `War Room: ${currentIncident.rule_name}`
                : 'Live Project Log Stream'}
            </Typography>
            <Chip
              icon={<LiveIcon sx={{ fontSize: '12px !important', animation: connected ? 'pulse 2s infinite' : 'none' }} />}
              label={connected ? 'LIVE' : 'OFFLINE'}
              color={connected ? 'error' : 'default'}
              size="small"
            />
            {currentIncident && (
              <Chip
                label={`${currentIncident.id} • ${currentIncident.status.toUpperCase()}`}
                size="small"
                color={currentIncident.status === 'active' ? 'warning' : 'success'}
                variant="outlined"
              />
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', wordBreak: 'break-all' }}>
            Room: <code>live_logs_{user?.projectId || 'unknown'}</code> &bull; Project:{' '}
            <strong>{user?.projectName || 'SentinelX'}</strong>
          </Typography>
        </Box>

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          alignItems={{ xs: 'stretch', sm: 'center' }}
        >
          {incidents.length > 0 && (
            <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 240 } }}>
              <Select
                value={currentIncident?.id || ''}
                onChange={(e) => setSearchParams(e.target.value ? { incidentId: e.target.value } : {})}
              >
                {incidents.slice(0, 15).map((inc) => (
                  <MenuItem key={inc.id} value={inc.id}>
                    [{inc.status.toUpperCase()}] {inc.rule_name} ({inc.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          {currentIncident?.status === 'active' && (
            <Button
              variant="contained"
              color="success"
              startIcon={<ResolveIcon />}
              onClick={() => setResolveOpen(true)}
              sx={{ whiteSpace: 'nowrap' }}
            >
              Mark Resolved
            </Button>
          )}
        </Stack>
      </Box>

      {actionError && (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {actionError}
        </Alert>
      )}

      {/* Filter Bar */}
      <Stack direction="row" alignItems="center" flexWrap="wrap" sx={{ gap: 1.25 }}>
        <Stack direction="row" spacing={0.75} flexWrap="wrap">
          {['all', 'error', 'warn', 'info'].map((lvl) => (
            <Chip
              key={lvl}
              label={lvl.toUpperCase()}
              size="small"
              color={levelFilter === lvl ? (lvl === 'error' ? 'error' : lvl === 'warn' ? 'warning' : 'primary') : 'default'}
              variant={levelFilter === lvl ? 'filled' : 'outlined'}
              clickable
              onClick={() => setLevelFilter(lvl)}
            />
          ))}
        </Stack>

        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 165 } }}>
          <Select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)}>
            <MenuItem value="all">All Services</MenuItem>
            {availableServices.map((svc) => (
              <MenuItem key={svc} value={svc}>
                {svc}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <TextField
          size="small"
          placeholder="Filter stream text / traceId..."
          value={textFilter}
          onChange={(e) => setTextFilter(e.target.value)}
          sx={{ minWidth: { xs: '100%', sm: 220 }, flexGrow: { sm: 1, lg: 0 } }}
        />

        <Stack direction="row" spacing={1.25} sx={{ width: { xs: '100%', sm: 'auto' } }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={paused ? <PlayIcon /> : <PauseIcon />}
            onClick={() => setPaused((p) => !p)}
            sx={{ flex: { xs: 1, sm: 'none' } }}
          >
            {paused ? 'Resume' : 'Pause'}
          </Button>

          <Button
            size="small"
            variant="outlined"
            color="inherit"
            startIcon={<ClearIcon />}
            onClick={() => setLiveLogs([])}
            sx={{ flex: { xs: 1, sm: 'none' } }}
          >
            Clear
          </Button>
        </Stack>
      </Stack>

      {/* Main Split: Terminal + Team Chat / Pinned Findings */}
      <Grid container spacing={2.5} sx={{ flexGrow: 1, alignItems: 'stretch' }}>
        <Grid size={{ xs: 12, lg: 7 }} sx={{ height: { xs: 400, lg: 660 }, display: 'flex', flexDirection: 'column' }}>
          <Paper
            sx={{
              flexGrow: 1,
              height: '100%',
              bgcolor: '#050a12',
              color: '#cbd5e1',
              fontFamily: '"JetBrains Mono", monospace',
              p: { xs: 1.75, sm: 2.25 },
              borderRadius: 3.5,
              overflowY: 'auto',
              border: '1px solid',
              borderColor: 'divider',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <Box
              sx={{
                borderBottom: '1px dashed rgba(148,163,184,0.22)',
                pb: 1,
                mb: 1.5,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 1,
                flexWrap: 'wrap',
              }}
            >
              <Typography variant="caption" sx={{ color: '#7dd3fc', fontFamily: 'inherit' }}>
                {BaseUrl.replace(/^http/, 'ws')} &bull; {visibleLogs.length} line(s)
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: connected ? '#34d399' : '#f43f5e', fontFamily: 'inherit' }}
              >
                {connected ? '● receiving' : '○ disconnected'}
              </Typography>
            </Box>

            {visibleLogs.length === 0 ? (
              <Typography variant="body2" sx={{ color: '#64748b', fontFamily: 'inherit', py: 2 }}>
                Waiting for matching logs in this project...
              </Typography>
            ) : (
              visibleLogs.map((log) => (
                <Box
                  key={log.id}
                  sx={{
                    mb: 0.85,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: { xs: 1, sm: 1.5 },
                    fontFamily: 'inherit',
                    fontSize: { xs: '0.76rem', sm: '0.84rem' },
                    lineHeight: 1.55,
                    '&:hover .pin-btn': { opacity: 1 },
                  }}
                >
                  <Typography component="span" sx={{ color: '#64748b', whiteSpace: 'nowrap', fontFamily: 'inherit', fontSize: 'inherit' }}>
                    {formatTime(log.timestamp)}
                  </Typography>
                  <Typography
                    component="span"
                    sx={{ color: '#38bdf8', whiteSpace: 'nowrap', fontFamily: 'inherit', fontSize: 'inherit' }}
                  >
                    [{log.service}]
                  </Typography>
                  <Typography
                    component="span"
                    sx={{
                      flexGrow: 1,
                      color: levelColorHex(log.level),
                      fontFamily: 'inherit',
                      fontSize: 'inherit',
                      wordBreak: 'break-word',
                    }}
                  >
                    {log.message}
                    {log.traceId ? ` (trace: ${log.traceId})` : ''}
                  </Typography>
                  <Tooltip title="Pin finding to War Room">
                    <IconButton
                      size="small"
                      className="pin-btn"
                      onClick={() => handlePinLog(log)}
                      sx={{ opacity: { xs: 0.85, md: 0.45 }, color: '#94a3b8', p: 0.35 }}
                    >
                      <PinIcon sx={{ fontSize: 15 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              ))
            )}
            <div ref={logEndRef} />
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {currentIncident && (
            <AIDiagnosisCard
              incident={currentIncident}
              onDiagnose={handleDiagnoseIncident}
              analyzing={analyzing}
              compact
            />
          )}

          {/* Pinned Findings */}
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              maxHeight: { xs: 200, lg: 170 },
              overflowY: 'auto',
              borderRadius: 3.5,
              borderColor: 'divider',
              bgcolor: 'background.paper',
            }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.25, display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <PinIcon fontSize="small" color="warning" /> Pinned Findings ({pins.length})
            </Typography>
            {pins.length === 0 ? (
              <Typography variant="caption" color="text.secondary">
                Tap the pin icon on any log line to highlight root causes for your team.
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {pins.map((pin) => (
                  <Box
                    key={pin.id}
                    sx={{
                      p: 1.25,
                      borderRadius: 2,
                      bgcolor: (theme) => alpha(theme.palette.warning.main, 0.08),
                      border: '1px solid',
                      borderColor: 'divider',
                      position: 'relative',
                    }}
                  >
                    <IconButton
                      size="small"
                      onClick={() => handleUnpin(pin.id)}
                      sx={{ position: 'absolute', top: 4, right: 4 }}
                    >
                      <CloseIcon sx={{ fontSize: 14 }} />
                    </IconButton>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'warning.main', display: 'block', pr: 3 }}>
                      {pin.service} &bull; {pin.pinnedBy}
                    </Typography>
                    <Typography variant="caption" sx={{ fontFamily: '"JetBrains Mono", monospace', wordBreak: 'break-word', display: 'block', mt: 0.35 }}>
                      {pin.message}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </Paper>

          {/* Team War Room Chat */}
          <Paper
            variant="outlined"
            sx={{
              p: { xs: 2, sm: 2.5 },
              minHeight: { xs: 440, lg: 440 },
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              borderRadius: 3.5,
              borderColor: 'divider',
              bgcolor: 'background.paper',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Incident Team Chat
              </Typography>
              <Chip label={`${chatMessages.length} msg(s)`} size="small" variant="outlined" />
            </Box>
            <Box sx={{ flexGrow: 1, maxHeight: { xs: 300, lg: 360 }, overflowY: 'auto', mb: 2, pr: 0.75 }}>
              {chatMessages.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                  Coordinate incident triage live with engineers in your project.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {chatMessages.map((msg) => (
                    <Box
                      key={msg.id}
                      sx={{
                        p: 1.5,
                        borderRadius: 2.5,
                        bgcolor: 'rgba(148,163,184,0.07)',
                        border: '1px solid',
                        borderColor: 'divider',
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.light' }}>
                          {msg.user} ({msg.role})
                        </Typography>
                        <Typography variant="caption" color="text.disabled">
                          {formatTime(msg.createdAt)}
                        </Typography>
                      </Box>
                      <Typography variant="body2" sx={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {msg.message}
                      </Typography>
                    </Box>
                  ))}
                  <div ref={chatEndRef} />
                </Stack>
              )}
            </Box>

            <Box component="form" onSubmit={handleSendChat} sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-end' }}>
              <TextField
                fullWidth
                multiline
                minRows={2}
                maxRows={4}
                placeholder="Share triage notes, trace findings, or next steps... (Enter to send)"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendChat(e);
                  }
                }}
              />
              <Button
                type="submit"
                variant="contained"
                disabled={!chatInput.trim() || !connected}
                startIcon={<SendIcon fontSize="small" />}
                sx={{ minHeight: 54, px: 2.25, flexShrink: 0 }}
                aria-label="Send message"
              >
                Send
              </Button>
            </Box>
          </Paper>
        </Grid>
      </Grid>

      {/* Resolve Incident Dialog */}
      <Dialog open={resolveOpen} onClose={() => setResolveOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          Resolve Incident: {currentIncident?.id}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Record root cause and fix notes for <strong>{currentIncident?.rule_name}</strong>.
          </Typography>
          <TextField
            label="Postmortem Notes"
            multiline
            rows={4}
            fullWidth
            placeholder="e.g., Restarted payment-service and verified Razorpay order creation..."
            value={postmortemNotes}
            onChange={(e) => setPostmortemNotes(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setResolveOpen(false)} color="inherit">
            Cancel
          </Button>
          <Button variant="contained" color="success" disabled={resolving} onClick={handleConfirmResolve}>
            {resolving ? 'Saving...' : 'Mark Resolved'}
          </Button>
        </DialogActions>
      </Dialog>

      <style>
        {`
          @keyframes pulse {
            0% { opacity: 1; }
            50% { opacity: 0.4; }
            100% { opacity: 1; }
          }
        `}
      </style>
    </Box>
  );
}
