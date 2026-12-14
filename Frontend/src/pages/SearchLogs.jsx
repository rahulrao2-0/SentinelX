import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  TextField,
  Paper,
  Card,
  CardContent,
  InputAdornment,
  IconButton,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Stack,
  FormControl,
  Select,
  MenuItem,
  Tooltip,
  alpha,
} from '@mui/material';
import {
  Search as SearchIcon,
  AutoAwesome as AiIcon,
  AccountTree as TraceIcon,
  Bolt as CacheIcon,
  Storage as EsIcon,
  Error as ErrorIcon,
  Refresh as RefreshIcon,
  Code as MetaIcon,
} from '@mui/icons-material';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const QUICK_PROMPTS = [
  'errors in the last hour',
  'warnings today',
  'timeout',
];

const LEVEL_FILTERS = ['all', 'error', 'warn', 'info'];

export default function SearchLogs() {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [services, setServices] = useState([]);
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState('');
  const [parser, setParser] = useState('none');
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [traceOpen, setTraceOpen] = useState(false);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceData, setTraceData] = useState(null);
  const [traceError, setTraceError] = useState('');

  const [metaLog, setMetaLog] = useState(null);

  const fetchLogs = useCallback(async (searchText, levelValue, serviceValue, bypassCache = false) => {
    setLoading(true);
    setErrorMsg('');

    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('q', searchText.trim());
      if (levelValue && levelValue !== 'all') params.set('level', levelValue);
      if (serviceValue && serviceValue !== 'all') params.set('service', serviceValue);
      if (bypassCache) params.set('fresh', '1');

      const res = await fetch(`${BaseUrl}/api/logs/search?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || `Search failed (${res.status})`);
      }

      setLogs(data.logs || []);
      setSummary(data.summary || '');
      setParser(data.parser || 'none');
      setCached(Boolean(data.cached));
    } catch (err) {
      setErrorMsg(err.message || 'Unable to search logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`${BaseUrl}/api/logs/search`, { credentials: 'include' }),
      fetch(`${BaseUrl}/api/logs/services`, { credentials: 'include' }),
    ])
      .then(async ([searchRes, svcRes]) => {
        const searchData = await searchRes.json();
        const svcData = svcRes.ok ? await svcRes.json() : {};
        if (!active) return;

        if (!searchRes.ok) {
          throw new Error(searchData.message || `Search failed (${searchRes.status})`);
        }
        setLogs(searchData.logs || []);
        setSummary(searchData.summary || '');
        setParser(searchData.parser || 'none');
        setCached(Boolean(searchData.cached));
        if (Array.isArray(svcData.services)) {
          setServices(svcData.services);
        }
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message || 'Unable to search logs.');
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    fetchLogs(query, levelFilter, serviceFilter);
  };

  const handleLevelChange = (nextLevel) => {
    setLevelFilter(nextLevel);
    fetchLogs(query, nextLevel, serviceFilter);
  };

  const handleServiceChange = (nextService) => {
    setServiceFilter(nextService);
    fetchLogs(query, levelFilter, nextService);
  };

  const handleQuickPrompt = (promptText) => {
    setQuery(promptText);
    fetchLogs(promptText, levelFilter, serviceFilter);
  };

  const handleOpenTrace = async (traceId) => {
    if (!traceId) return;
    setTraceOpen(true);
    setTraceLoading(true);
    setTraceError('');
    setTraceData(null);

    try {
      const res = await fetch(
        `${BaseUrl}/api/logs/trace/${encodeURIComponent(traceId)}`,
        { credentials: 'include' }
      );
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || `Failed to load trace (${res.status})`);
      }

      setTraceData(data);
    } catch (err) {
      setTraceError(err.message || 'Unable to load trace chain.');
    } finally {
      setTraceLoading(false);
    }
  };

  const getLevelColor = (level) => {
    if (level === 'error') return 'error';
    if (level === 'warn') return 'warning';
    return 'success';
  };

  const formatTimestamp = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ textAlign: 'center', pt: { xs: 0.5, sm: 1 } }}>
        <Typography variant="h4" gutterBottom>
          Natural Language Search
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Ask in plain English — powered by hybrid intent extraction, Elasticsearch, and Redis caching.
        </Typography>
      </Box>

      {/* Search Form */}
      <Box component="form" onSubmit={handleSubmit} sx={{ maxWidth: 840, width: '100%', mx: 'auto' }}>
        <TextField
          fullWidth
          variant="outlined"
          placeholder="e.g., 'Show me payment errors from the last hour'"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{
            '& .MuiOutlinedInput-root': {
              bgcolor: 'background.paper',
              borderRadius: 3.5,
              boxShadow: (theme) => `0 10px 32px ${alpha(theme.palette.primary.main, 0.14)}`,
              '&.Mui-focused': {
                boxShadow: (theme) => `0 10px 32px ${alpha(theme.palette.primary.main, 0.28)}`,
              },
              '& input': { py: { xs: 1.6, sm: 2 }, fontSize: { xs: '0.95rem', sm: '1.05rem' } },
            },
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <AiIcon sx={{ color: 'primary.main', fontSize: { xs: 22, sm: 26 } }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  type="submit"
                  disabled={loading}
                  aria-label="Run search"
                  sx={{
                    background: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
                    color: '#04111f',
                    borderRadius: 2.5,
                    p: 1.1,
                    '&:hover': { opacity: 0.92 },
                  }}
                >
                  {loading ? <CircularProgress size={20} color="inherit" /> : <SearchIcon />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />

        <Stack direction="row" spacing={1} sx={{ mt: 1.75, justifyContent: 'center', flexWrap: 'wrap', gap: 1 }}>
          {QUICK_PROMPTS.map((prompt) => (
            <Chip
              key={prompt}
              label={prompt}
              size="small"
              variant="outlined"
              clickable
              onClick={() => handleQuickPrompt(prompt)}
              sx={{ borderColor: 'divider' }}
            />
          ))}
        </Stack>
      </Box>

      {/* Filter & Status Bar */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', lg: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', lg: 'center' },
          gap: 2,
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ gap: 1.25 }}>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
            {LEVEL_FILTERS.map((lvl) => (
              <Chip
                key={lvl}
                label={lvl.toUpperCase()}
                size="small"
                color={levelFilter === lvl ? (lvl === 'all' ? 'primary' : getLevelColor(lvl)) : 'default'}
                variant={levelFilter === lvl ? 'filled' : 'outlined'}
                clickable
                onClick={() => handleLevelChange(lvl)}
              />
            ))}
          </Stack>

          <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 185 } }}>
            <Select
              value={serviceFilter}
              onChange={(e) => handleServiceChange(e.target.value)}
              displayEmpty
              sx={{ fontSize: '0.85rem' }}
            >
              <MenuItem value="all">All Services</MenuItem>
              {services.map((svc) => (
                <MenuItem key={svc} value={svc}>
                  {svc}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Tooltip title="Bypass 30s Redis search cache and query Elasticsearch directly">
            <Button
              size="small"
              variant="outlined"
              startIcon={<RefreshIcon />}
              disabled={loading}
              onClick={() => fetchLogs(query, levelFilter, serviceFilter, true)}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              Fresh Query
            </Button>
          </Tooltip>
        </Stack>

        {summary && (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ gap: 1 }}>
            <Typography variant="caption" color="text.secondary">
              {summary}
            </Typography>
            {parser !== 'none' && (
              <Chip
                size="small"
                label={parser === 'llm' ? 'Parser: LLM' : 'Parser: Rules'}
                color={parser === 'llm' ? 'secondary' : 'default'}
                variant="outlined"
              />
            )}
            <Chip
              size="small"
              icon={cached ? <CacheIcon fontSize="small" /> : <EsIcon fontSize="small" />}
              label={cached ? 'Redis Cache Hit' : 'Elasticsearch'}
              color={cached ? 'success' : 'primary'}
              variant="outlined"
            />
          </Stack>
        )}
      </Box>

      {errorMsg && (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {errorMsg}
        </Alert>
      )}

      {/* Results */}
      {logs.length === 0 && !loading ? (
        <Card>
          <CardContent sx={{ py: 5, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              No matching logs found for your project.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile Stacked Log Cards */}
          <Stack spacing={1.75} sx={{ display: { xs: 'flex', md: 'none' } }}>
            {logs.map((log) => {
              const hasMeta = log.metadata && Object.keys(log.metadata).length > 0;
              return (
                <Card key={log.id}>
                  <CardContent sx={{ p: 2.25, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip label={(log.level || 'info').toUpperCase()} color={getLevelColor(log.level)} size="small" />
                        <Chip
                          label={log.service || 'unknown-service'}
                          size="small"
                          variant="outlined"
                          sx={{ fontFamily: '"JetBrains Mono", monospace' }}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: '"JetBrains Mono", monospace' }}>
                        {formatTimestamp(log.timestamp || log.receivedAt)}
                      </Typography>
                    </Box>

                    <Typography
                      variant="body2"
                      sx={{
                        fontFamily: '"JetBrains Mono", monospace',
                        fontSize: '0.84rem',
                        wordBreak: 'break-word',
                        bgcolor: 'rgba(6,13,24,0.6)',
                        p: 1.25,
                        borderRadius: 2,
                      }}
                    >
                      {log.message}
                    </Typography>

                    {(log.traceId || hasMeta) && (
                      <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 1 }}>
                        {log.traceId && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<TraceIcon />}
                            onClick={() => handleOpenTrace(log.traceId)}
                            sx={{ fontFamily: '"JetBrains Mono", monospace', fontSize: '0.75rem' }}
                          >
                            {log.traceId}
                          </Button>
                        )}
                        {hasMeta && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="secondary"
                            startIcon={<MetaIcon />}
                            onClick={() => setMetaLog(log)}
                          >
                            Metadata
                          </Button>
                        )}
                      </Stack>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </Stack>

          {/* Desktop Table */}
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
                  <TableCell sx={{ fontWeight: 700 }}>Timestamp</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Level</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Service</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Message</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Trace ID</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {logs.map((log) => {
                  const hasMeta = log.metadata && Object.keys(log.metadata).length > 0;
                  return (
                    <TableRow key={log.id} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                      <TableCell sx={{ color: 'text.secondary', fontFamily: '"JetBrains Mono", monospace', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {formatTimestamp(log.timestamp || log.receivedAt)}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={(log.level || 'info').toUpperCase()}
                          color={getLevelColor(log.level)}
                          size="small"
                        />
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={log.service || 'unknown-service'}
                          size="small"
                          sx={{ bgcolor: 'rgba(148,163,184,0.1)', fontFamily: '"JetBrains Mono", monospace', fontSize: '0.78rem' }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontFamily: '"JetBrains Mono", monospace', fontSize: '0.85rem', wordBreak: 'break-word' }}>
                        {log.message}
                      </TableCell>
                      <TableCell>
                        {log.traceId ? (
                          <Chip
                            icon={<TraceIcon fontSize="small" />}
                            label={log.traceId}
                            size="small"
                            color="primary"
                            variant="outlined"
                            clickable
                            onClick={() => handleOpenTrace(log.traceId)}
                            sx={{ fontFamily: '"JetBrains Mono", monospace' }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            —
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {hasMeta ? (
                          <Tooltip title="Inspect log metadata & stack">
                            <IconButton size="small" onClick={() => setMetaLog(log)}>
                              <MetaIcon fontSize="small" color="primary" />
                            </IconButton>
                          </Tooltip>
                        ) : (
                          <Typography variant="caption" color="text.disabled">—</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {/* Trace Correlation Modal */}
      <Dialog open={traceOpen} onClose={() => setTraceOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <TraceIcon color="primary" />
          Request Trace Chain
        </DialogTitle>
        <DialogContent dividers>
          {traceLoading && (
            <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress />
            </Box>
          )}

          {traceError && <Alert severity="error">{traceError}</Alert>}

          {traceData && !traceLoading && (
            <Box>
              <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', gap: 1 }}>
                <Chip label={`Trace: ${traceData.traceId}`} size="small" sx={{ fontFamily: '"JetBrains Mono", monospace' }} />
                <Chip label={`Steps: ${traceData.stepCount}`} size="small" color="primary" variant="outlined" />
                <Chip label={`Duration: ${traceData.durationMs}ms`} size="small" variant="outlined" />
                <Chip
                  label={traceData.cached ? 'Redis Cache Hit' : 'Elasticsearch'}
                  size="small"
                  color={traceData.cached ? 'success' : 'default'}
                  variant="outlined"
                />
              </Stack>

              {traceData.rootCause && (
                <Alert icon={<ErrorIcon />} severity="error" sx={{ mb: 2, borderRadius: 2.5 }}>
                  <strong>Likely Root Cause:</strong> [{traceData.rootCause.service}] {traceData.rootCause.message}
                </Alert>
              )}

              <Stack spacing={1.5}>
                {traceData.steps.map((step, idx) => (
                  <Paper
                    key={step.id || idx}
                    variant="outlined"
                    sx={{
                      p: 1.75,
                      borderRadius: 2.5,
                      borderLeft: '4px solid',
                      borderLeftColor: step.level === 'error' ? 'error.main' : step.level === 'warn' ? 'warning.main' : 'primary.main',
                    }}
                  >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 0.75 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          #{idx + 1}
                        </Typography>
                        <Chip label={step.service} size="small" sx={{ fontFamily: '"JetBrains Mono", monospace' }} />
                        <Chip label={(step.level || 'info').toUpperCase()} size="small" color={getLevelColor(step.level)} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: '"JetBrains Mono", monospace' }}>
                        {formatTimestamp(step.timestamp || step.receivedAt)}
                      </Typography>
                    </Box>
                    <Typography variant="body2" sx={{ fontFamily: '"JetBrains Mono", monospace', wordBreak: 'break-word' }}>
                      {step.message}
                    </Typography>
                  </Paper>
                ))}
              </Stack>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setTraceOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Metadata Inspector Modal */}
      <Dialog open={Boolean(metaLog)} onClose={() => setMetaLog(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          Log Metadata — {metaLog?.service}
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ fontFamily: '"JetBrains Mono", monospace', mb: 1.5, wordBreak: 'break-word' }}>
            {metaLog?.message}
          </Typography>
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              bgcolor: '#050a12',
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: '0.82rem',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              borderRadius: 2.5,
            }}
          >
            {JSON.stringify(metaLog?.metadata || {}, null, 2)}
          </Paper>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setMetaLog(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
