import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  TextField,
  Paper,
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
  alpha,
} from '@mui/material';
import {
  Search as SearchIcon,
  AutoAwesome as AiIcon,
  AccountTree as TraceIcon,
  Bolt as CacheIcon,
  Storage as EsIcon,
  Error as ErrorIcon,
} from '@mui/icons-material';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const QUICK_PROMPTS = [
  'errors in the last hour',
  'warnings today',
  'timeout',
];

const LEVEL_FILTERS = ['all', 'error', 'warn', 'info'];

export default function SearchLogs() {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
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

  const fetchLogs = useCallback(async (searchText, levelValue) => {
    setLoading(true);
    setErrorMsg('');

    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set('q', searchText.trim());
      if (levelValue && levelValue !== 'all') params.set('level', levelValue);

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
    fetch(`${BaseUrl}/api/logs/search`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.message || `Search failed (${res.status})`);
        }
        setLogs(data.logs || []);
        setSummary(data.summary || '');
        setParser(data.parser || 'none');
        setCached(Boolean(data.cached));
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
    fetchLogs(query, levelFilter);
  };

  const handleLevelChange = (nextLevel) => {
    setLevelFilter(nextLevel);
    fetchLogs(query, nextLevel);
  };

  const handleQuickPrompt = (promptText) => {
    setQuery(promptText);
    fetchLogs(promptText, levelFilter);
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
    <Box>
      <Box sx={{ mb: 3, textAlign: 'center' }}>
        <Typography variant="h4" gutterBottom>
          Natural Language Search
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Ask in plain English — powered by hybrid intent extraction, Elasticsearch, and Redis caching.
        </Typography>
      </Box>

      <Box component="form" onSubmit={handleSubmit} sx={{ maxWidth: 820, mx: 'auto', mb: 3 }}>
        <TextField
          fullWidth
          variant="outlined"
          placeholder="e.g., 'Show me payment errors from the last hour'"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{
            '& .MuiOutlinedInput-root': {
              bgcolor: 'background.paper',
              borderRadius: 3,
              boxShadow: (theme) => `0 8px 32px ${alpha(theme.palette.primary.main, 0.15)}`,
              transition: 'all 0.3s',
              '&.Mui-focused': {
                boxShadow: (theme) => `0 8px 32px ${alpha(theme.palette.primary.main, 0.3)}`,
              },
              '& input': { p: 2.2, fontSize: '1.05rem' },
            },
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start" sx={{ pl: 1 }}>
                <AiIcon sx={{ color: 'primary.main', fontSize: 28 }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end" sx={{ pr: 1 }}>
                <IconButton
                  type="submit"
                  disabled={loading}
                  sx={{
                    bgcolor: 'primary.main',
                    color: '#fff',
                    borderRadius: 2,
                    '&:hover': { bgcolor: 'primary.dark' },
                  }}
                >
                  {loading ? <CircularProgress size={20} color="inherit" /> : <SearchIcon />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />

        <Stack direction="row" spacing={1} sx={{ mt: 1.5, justifyContent: 'center', flexWrap: 'wrap', gap: 1 }}>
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

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="h6" sx={{ fontWeight: 600, mr: 1 }}>
            Logs
          </Typography>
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

        {summary && (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Typography variant="body2" color="text.secondary">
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
        <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
          {errorMsg}
        </Alert>
      )}

      <TableContainer component={Paper} sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Table>
          <TableHead sx={{ bgcolor: (theme) => alpha(theme.palette.primary.main, 0.05) }}>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>Timestamp</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Level</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Service</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Message</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Trace ID</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.length === 0 && !loading ? (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  No matching logs found for your project.
                </TableCell>
              </TableRow>
            ) : (
              logs.map((log) => (
                <TableRow key={log.id} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                  <TableCell sx={{ color: 'text.secondary', fontFamily: 'monospace', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                    {formatTimestamp(log.timestamp || log.receivedAt)}
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={(log.level || 'info').toUpperCase()}
                      color={getLevelColor(log.level)}
                      size="small"
                      sx={{ fontWeight: 'bold', borderRadius: 1.5, px: 0.5 }}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography
                      variant="body2"
                      sx={{
                        bgcolor: 'rgba(255,255,255,0.05)',
                        display: 'inline-block',
                        px: 1,
                        py: 0.5,
                        borderRadius: 1,
                        fontFamily: 'monospace',
                        fontSize: '0.8rem',
                      }}
                    >
                      {log.service || 'unknown-service'}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.88rem' }}>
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
                        sx={{ fontFamily: 'monospace' }}
                      />
                    ) : (
                      <Typography variant="caption" color="text.disabled">
                        —
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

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
                <Chip label={`Trace: ${traceData.traceId}`} size="small" sx={{ fontFamily: 'monospace' }} />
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
                <Alert icon={<ErrorIcon />} severity="error" sx={{ mb: 2 }}>
                  <strong>Likely Root Cause:</strong> [{traceData.rootCause.service}] {traceData.rootCause.message}
                </Alert>
              )}

              <Stack spacing={1.5}>
                {traceData.steps.map((step, idx) => (
                  <Paper
                    key={step.id || idx}
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      borderLeft: '4px solid',
                      borderLeftColor: step.level === 'error' ? 'error.main' : step.level === 'warn' ? 'warning.main' : 'primary.main',
                    }}
                  >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          #{idx + 1}
                        </Typography>
                        <Chip label={step.service} size="small" sx={{ fontFamily: 'monospace' }} />
                        <Chip label={(step.level || 'info').toUpperCase()} size="small" color={getLevelColor(step.level)} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                        {formatTimestamp(step.timestamp || step.receivedAt)}
                      </Typography>
                    </Box>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                      {step.message}
                    </Typography>
                  </Paper>
                ))}
              </Stack>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTraceOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
