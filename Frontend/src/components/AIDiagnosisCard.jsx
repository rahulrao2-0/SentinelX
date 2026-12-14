import React from 'react';
import {
  Box,
  Typography,
  Chip,
  Button,
  IconButton,
  Tooltip,
  CircularProgress,
  Stack,
  alpha,
} from '@mui/material';
import {
  AutoAwesome as AiIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';

const parseAIAnalysis = (raw) => {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Plain-text fallback
  }
  return { rootCause: String(raw), suggestedFix: '', confidence: 'medium' };
};

export default function AIDiagnosisCard({
  incident,
  onDiagnose,
  analyzing = false,
  compact = false,
}) {
  if (!incident) return null;
  const parsed = parseAIAnalysis(incident.ai_analysis);

  if (!parsed) {
    if (!onDiagnose) return null;
    return (
      <Button
        size="small"
        variant="outlined"
        color="secondary"
        startIcon={analyzing ? <CircularProgress size={14} color="inherit" /> : <AiIcon fontSize="small" />}
        disabled={analyzing}
        onClick={() => onDiagnose(incident.id)}
        sx={{ alignSelf: 'flex-start', mt: compact ? 0.5 : 0 }}
      >
        {analyzing ? 'Diagnosing...' : 'AI Diagnose'}
      </Button>
    );
  }

  return (
    <Box
      sx={{
        p: compact ? 1.25 : 1.75,
        mt: compact ? 0.75 : 0,
        borderRadius: 2.5,
        bgcolor: (theme) => alpha(theme.palette.secondary.main, 0.1),
        border: '1px solid',
        borderColor: (theme) => alpha(theme.palette.secondary.main, 0.3),
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 0.75 }}>
        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
          <AiIcon sx={{ fontSize: 16, color: 'secondary.light' }} />
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'secondary.light', letterSpacing: '0.03em' }}>
            AI Root Cause
          </Typography>
          {parsed.confidence && (
            <Chip
              label={parsed.confidence.toUpperCase()}
              size="small"
              color={parsed.confidence === 'high' ? 'success' : 'secondary'}
              variant="outlined"
              sx={{ height: 18, fontSize: '0.65rem' }}
            />
          )}
        </Stack>

        {onDiagnose && (
          <Tooltip title="Re-run AI diagnosis with latest logs">
            <span>
              <IconButton
                size="small"
                disabled={analyzing}
                onClick={() => onDiagnose(incident.id)}
                sx={{ p: 0.25, color: 'secondary.light' }}
              >
                {analyzing ? <CircularProgress size={14} color="inherit" /> : <RefreshIcon sx={{ fontSize: 15 }} />}
              </IconButton>
            </span>
          </Tooltip>
        )}
      </Box>

      <Typography variant="caption" sx={{ display: 'block', color: 'text.primary', lineHeight: 1.45, wordBreak: 'break-word' }}>
        {parsed.rootCause}
      </Typography>

      {parsed.suggestedFix && (
        <Typography variant="caption" sx={{ display: 'block', color: 'success.light', mt: 0.6, lineHeight: 1.45, wordBreak: 'break-word' }}>
          <strong>Suggested Fix:</strong> {parsed.suggestedFix}
        </Typography>
      )}
    </Box>
  );
}
