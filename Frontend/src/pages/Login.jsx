import React, { useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Tabs,
  Tab,
  Alert,
  Chip,
  InputAdornment,
  IconButton,
  Stack,
} from '@mui/material';
import {
  Visibility,
  VisibilityOff,
  Person as PersonIcon,
  Business as ProjectIcon,
  VpnKey as KeyIcon,
  Email as EmailIcon,
  Lock as LockIcon,
  AdminPanelSettings as AdminIcon,
  Engineering as EngineerIcon,
  Shield as ShieldIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

/**
 * Send an authentication request to the backend and throw a readable error on failure.
 */
async function postAuth(endpoint, payload) {
  let response;
  try {
    response = await fetch(`${BaseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(`Unable to reach SentinelX server (${BaseUrl}).`);
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    // Non-JSON response body
  }

  if (!response.ok) {
    throw new Error(data.message || `Request failed with status ${response.status}`);
  }

  return data;
}

export default function Login() {
  const [tab, setTab] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectKey, setProjectKey] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleTabChange = (event, newTab) => {
    setTab(newTab);
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      let data;

      if (tab === 0) {
        if (!email.trim() || !password) {
          setErrorMsg('Please enter both email and password.');
          return;
        }
        data = await postAuth('/api/auth/LoginUser', {
          email: email.trim(),
          password,
        });
      } else if (tab === 1) {
        if (!name.trim() || !email.trim() || !password || !projectName.trim()) {
          setErrorMsg('All fields are required to create a project.');
          return;
        }
        data = await postAuth('/api/auth/SignupProjectAdministrator', {
          name: name.trim(),
          email: email.trim(),
          password,
          projectName: projectName.trim(),
        });
      } else {
        if (!name.trim() || !email.trim() || !password || !projectKey.trim()) {
          setErrorMsg('Please enter your details and the Project ID or API Key.');
          return;
        }
        data = await postAuth('/api/auth/SignupProjectEngineer', {
          name: name.trim(),
          email: email.trim(),
          password,
          projectKey: projectKey.trim(),
        });
      }

      login(data.user || data);
      navigate('/');
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        px: { xs: 2, sm: 3 },
        py: { xs: 3, sm: 5 },
      }}
    >
      <Card sx={{ maxWidth: 480, width: '100%', p: { xs: 1, sm: 2.5 }, borderRadius: 4 }}>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack alignItems="center" spacing={1} sx={{ mb: 3, textAlign: 'center' }}>
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: 3,
                background: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 24px rgba(56, 189, 248, 0.35)',
                mb: 0.5,
              }}
            >
              <ShieldIcon sx={{ color: '#04111f', fontSize: 28 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>
              SentinelX
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Multi-Tenant Log Observability &amp; Incident Response
            </Typography>
          </Stack>

          <Tabs
            value={tab}
            onChange={handleTabChange}
            variant="fullWidth"
            sx={{
              mb: 2.5,
              borderBottom: 1,
              borderColor: 'divider',
              '& .MuiTab-root': { fontSize: { xs: '0.78rem', sm: '0.85rem' }, fontWeight: 600, py: 1.25 },
            }}
          >
            <Tab label="Sign In" />
            <Tab label="New Project" />
            <Tab label="Join Team" />
          </Tabs>

          <Box sx={{ mb: 2.5, display: 'flex', justifyContent: 'center' }}>
            {tab === 0 && (
              <Chip
                label="Sign in to your SentinelX workspace"
                size="small"
                variant="outlined"
                sx={{ borderColor: 'divider', color: 'text.secondary' }}
              />
            )}
            {tab === 1 && (
              <Chip
                icon={<AdminIcon fontSize="small" />}
                label="Register as Project Admin"
                size="small"
                color="primary"
                variant="outlined"
              />
            )}
            {tab === 2 && (
              <Chip
                icon={<EngineerIcon fontSize="small" />}
                label="Join existing project as Engineer"
                size="small"
                color="secondary"
                variant="outlined"
              />
            )}
          </Box>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2.5 }}>
              {errorMsg}
            </Alert>
          )}

          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {tab !== 0 && (
              <TextField
                fullWidth
                label="Full Name"
                placeholder="e.g., Rahul Yadav"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                }}
              />
            )}

            {tab === 1 && (
              <TextField
                fullWidth
                label="Project / Org Name"
                placeholder="e.g., Local Mart"
                helperText="Creates an isolated project & generates a fresh SDK API Key"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <ProjectIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                }}
              />
            )}

            {tab === 2 && (
              <TextField
                fullWidth
                label="Project ID or API Key"
                placeholder="e.g., proj_123 or sk_localmart_abc123"
                helperText="Provided by your Project Administrator"
                required
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <KeyIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                }}
              />
            )}

            <TextField
              fullWidth
              label="Work Email"
              type="email"
              placeholder="e.g., engineer@localmart.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <EmailIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
              }}
            />

            <TextField
              fullWidth
              label="Password"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <LockIcon fontSize="small" color="action" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => setShowPassword(!showPassword)}
                      edge="end"
                    >
                      {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />

            <Button
              type="submit"
              fullWidth
              variant="contained"
              size="large"
              disabled={loading}
              sx={{ mt: 1, py: 1.4 }}
            >
              {loading
                ? 'Processing...'
                : tab === 0
                  ? 'Sign In'
                  : tab === 1
                    ? 'Create Project & Admin Account'
                    : 'Join Project as Engineer'}
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
