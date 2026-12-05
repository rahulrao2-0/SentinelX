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
  IconButton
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
  Engineering as EngineerIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';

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
    throw new Error('Unable to reach SentinelX server. Make sure the backend is running on port 3000.');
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
  // Tab 0 = Sign In, Tab 1 = Create Project (Admin), Tab 2 = Join Project (Engineer)
  const [tab, setTab] = useState(0);
  
  // Form fields matching MySQL schema:
  // projects table: (id, name, api_key)
  // users table: (id, project_id, name, email, password_hash, role)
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
        minHeight: '100vh', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        bgcolor: 'background.default',
        px: 2,
        py: 4
      }}
    >
      <Card sx={{ maxWidth: 460, width: '100%', p: { xs: 2, sm: 3 } }}>
        <CardContent>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Typography variant="h4" sx={{ fontWeight: 800, color: 'primary.main', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
              🛡️ SentinelX
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Centralized Observability & Incident Platform
            </Typography>
          </Box>

          <Tabs 
            value={tab} 
            onChange={handleTabChange} 
            variant="fullWidth" 
            sx={{ 
              mb: 3, 
              borderBottom: 1, 
              borderColor: 'divider',
              '& .MuiTab-root': { fontSize: '0.8rem', fontWeight: 600, py: 1 } 
            }}
          >
            <Tab label="Sign In" />
            <Tab label="New Project" />
            <Tab label="Join Team" />
          </Tabs>

          {/* Role badge indication according to schema */}
          <Box sx={{ mb: 2, display: 'flex', justifyContent: 'center' }}>
            {tab === 0 && (
              <Chip 
                label="Sign in to your SentinelX account" 
                size="small" 
                variant="outlined" 
                sx={{ borderColor: 'divider', color: 'text.secondary' }} 
              />
            )}
            {tab === 1 && (
              <Chip 
                icon={<AdminIcon fontSize="small" />} 
                label="Register as Project Administrator (role: admin)" 
                size="small" 
                color="primary" 
                variant="outlined" 
              />
            )}
            {tab === 2 && (
              <Chip 
                icon={<EngineerIcon fontSize="small" />} 
                label="Join as Project Engineer (role: engineer)" 
                size="small" 
                color="secondary" 
                variant="outlined" 
              />
            )}
          </Box>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
              {errorMsg}
            </Alert>
          )}

          <form onSubmit={handleSubmit}>
            {/* Field: Full Name (users.name NOT NULL) */}
            {tab !== 0 && (
              <TextField
                fullWidth
                label="Full Name"
                placeholder="e.g., Rahul Yadav"
                variant="outlined"
                margin="dense"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonIcon fontSize="small" color="action" />
                    </InputAdornment>
                  )
                }}
              />
            )}

            {/* Field: Project Name (projects.name) */}
            {tab === 1 && (
              <TextField
                fullWidth
                label="Project / Org Name"
                placeholder="e.g., Local Mart"
                helperText="Creates an isolated project namespace & generates an API Key"
                variant="outlined"
                margin="dense"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <ProjectIcon fontSize="small" color="action" />
                    </InputAdornment>
                  )
                }}
              />
            )}

            {/* Field: Project ID or API Key (users.project_id) */}
            {tab === 2 && (
              <TextField
                fullWidth
                label="Project ID or API Key"
                placeholder="e.g., proj_123 or sk_localmart_abc123"
                helperText="Provided by your Project Administrator"
                variant="outlined"
                margin="dense"
                required
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <KeyIcon fontSize="small" color="action" />
                    </InputAdornment>
                  )
                }}
              />
            )}

            {/* Field: Email (users.email UNIQUE NOT NULL) */}
            <TextField
              fullWidth
              label="Work Email"
              type="email"
              placeholder="e.g., engineer@localmart.com"
              variant="outlined"
              margin="dense"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <EmailIcon fontSize="small" color="action" />
                  </InputAdornment>
                )
              }}
            />

            {/* Field: Password (users.password_hash NOT NULL) */}
            <TextField
              fullWidth
              label="Password"
              type={showPassword ? 'text' : 'password'}
              variant="outlined"
              margin="dense"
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
                )
              }}
            />

            <Button 
              type="submit" 
              fullWidth 
              variant="contained" 
              size="large" 
              disabled={loading}
              sx={{ mt: 3, mb: 1, py: 1.2, fontWeight: 700 }}
            >
              {loading 
                ? 'Processing...' 
                : tab === 0 
                  ? 'Sign In' 
                  : tab === 1 
                    ? 'Create Project & Admin Account' 
                    : 'Join Project as Engineer'}
            </Button>
          </form>


        </CardContent>
      </Card>
    </Box>
  );
}
