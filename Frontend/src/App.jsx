import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import SearchLogs from './pages/SearchLogs';
import Alerts from './pages/Alerts';
import DebugRoom from './pages/DebugRoom';

const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#38bdf8',
      light: '#7dd3fc',
      dark: '#0284c7',
    },
    secondary: {
      main: '#818cf8',
      light: '#a5b4fc',
      dark: '#4f46e5',
    },
    error: {
      main: '#f43f5e',
      light: '#fda4af',
    },
    warning: {
      main: '#f59e0b',
      light: '#fcd34d',
    },
    success: {
      main: '#10b981',
      light: '#6ee7b7',
    },
    background: {
      default: '#060d18',
      paper: '#0c1829',
    },
    divider: 'rgba(148, 163, 184, 0.14)',
    text: {
      primary: '#f1f5f9',
      secondary: '#94a3b8',
    },
  },
  shape: {
    borderRadius: 14,
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    h4: {
      fontWeight: 800,
      letterSpacing: '-0.025em',
      fontSize: 'clamp(1.45rem, 2.5vw, 2rem)',
    },
    h5: {
      fontWeight: 700,
      letterSpacing: '-0.015em',
      fontSize: 'clamp(1.15rem, 2vw, 1.45rem)',
    },
    h6: {
      fontWeight: 700,
      fontSize: '1.05rem',
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
      letterSpacing: '0.01em',
    },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundImage:
            'radial-gradient(circle at 12% 0%, rgba(56, 189, 248, 0.08), transparent 42%), radial-gradient(circle at 88% 12%, rgba(129, 140, 248, 0.07), transparent 36%)',
          backgroundAttachment: 'fixed',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: 'linear-gradient(180deg, rgba(15, 29, 49, 0.92), rgba(10, 20, 36, 0.96))',
          boxShadow: '0 10px 30px rgba(2, 6, 23, 0.45)',
          border: '1px solid rgba(148, 163, 184, 0.14)',
          backdropFilter: 'blur(12px)',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          paddingInline: 16,
          minHeight: 38,
          boxShadow: 'none',
          transition: 'all 0.18s ease',
        },
        containedPrimary: {
          background: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
          color: '#04111f',
          fontWeight: 700,
          '&:hover': {
            background: 'linear-gradient(135deg, #7dd3fc 0%, #818cf8 100%)',
            boxShadow: '0 6px 20px rgba(56, 189, 248, 0.35)',
            transform: 'translateY(-1px)',
          },
        },
        outlined: {
          borderColor: 'rgba(148, 163, 184, 0.28)',
          '&:hover': {
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 600,
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          backgroundColor: 'rgba(6, 13, 24, 0.55)',
          '& fieldset': {
            borderColor: 'rgba(148, 163, 184, 0.2)',
          },
          '&:hover fieldset': {
            borderColor: 'rgba(56, 189, 248, 0.5)',
          },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: '#0c1829',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          borderRadius: 16,
        },
      },
    },
  },
});

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function PublicRoute({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/" replace /> : children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicRoute>
            <Login />
          </PublicRoute>
        }
      />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <Layout>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/search" element={<SearchLogs />} />
                <Route path="/alerts" element={<Alerts />} />
                <Route path="/rooms" element={<DebugRoom />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <ThemeProvider theme={darkTheme}>
      <CssBaseline />
      <AuthProvider>
        <Router>
          <AppRoutes />
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
