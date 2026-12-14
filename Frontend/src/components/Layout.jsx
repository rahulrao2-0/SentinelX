import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  List,
  Typography,
  Divider,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Badge,
  Snackbar,
  Alert,
  Button,
  Chip,
  alpha,
} from '@mui/material';
import {
  Menu as MenuIcon,
  Dashboard as DashboardIcon,
  Search as SearchIcon,
  NotificationsActive as AlertsIcon,
  BugReport as DebugIcon,
  AccountCircle,
  FiberManualRecord as DotIcon,
  Logout as LogoutIcon,
} from '@mui/icons-material';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const drawerWidth = 256;

const menuItems = [
  { text: 'Overview', icon: <DashboardIcon />, path: '/' },
  { text: 'AI Log Search', icon: <SearchIcon />, path: '/search' },
  { text: 'Alert Rules', icon: <AlertsIcon />, path: '/alerts' },
  { text: 'Debug Rooms', icon: <DebugIcon />, path: '/rooms' },
];

export default function Layout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [bannerAlert, setBannerAlert] = useState(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const currentPage =
    menuItems.find((item) => item.path === location.pathname)?.text || 'SentinelX';

  useEffect(() => {
    const socket = io(BaseUrl, { withCredentials: true });

    socket.on('new_alert', (incident) => {
      setBannerAlert(incident);
      setUnreadAlerts((prev) => prev + 1);
      window.dispatchEvent(new CustomEvent('sentinelx:new_alert', { detail: incident }));

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(`SentinelX Alert: ${incident.rule_name}`, {
          body: `${incident.target_service || 'All Services'} • ${incident.trigger_log?.message || ''}`,
        });
      }
    });

    socket.on('incident_updated', (patch) => {
      window.dispatchEvent(new CustomEvent('sentinelx:incident_updated', { detail: patch }));
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleDrawerToggle = () => {
    setMobileOpen((open) => !open);
  };

  const handleMenu = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleLogout = () => {
    handleClose();
    logout();
    navigate('/login');
  };

  const handleOpenIncidents = () => {
    setUnreadAlerts(0);
    setBannerAlert(null);
    navigate('/');
  };

  const drawer = (
    <Box
      sx={{
        height: '100%',
        bgcolor: '#08111f',
        display: 'flex',
        flexDirection: 'column',
        p: 2,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1, py: 1.25 }}>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 2.5,
            background: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 20px rgba(56, 189, 248, 0.35)',
          }}
        >
          <Typography variant="h6" sx={{ color: '#04111f', fontWeight: 800, lineHeight: 1 }}>
            S
          </Typography>
        </Box>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
            SentinelX
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Observability Cloud
          </Typography>
        </Box>
      </Box>

      <Divider sx={{ my: 2 }} />

      <List sx={{ flexGrow: 1, p: 0 }}>
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <ListItem key={item.text} disablePadding sx={{ mb: 1 }}>
              <ListItemButton
                selected={isActive}
                onClick={() => {
                  if (item.path === '/') setUnreadAlerts(0);
                  navigate(item.path);
                  setMobileOpen(false);
                }}
                sx={{
                  py: 1.2,
                  px: 1.75,
                  borderRadius: 2.5,
                  border: '1px solid',
                  borderColor: isActive ? alpha('#38bdf8', 0.35) : 'transparent',
                  '&.Mui-selected': {
                    bgcolor: alpha('#38bdf8', 0.14),
                    color: 'primary.light',
                    '&:hover': {
                      bgcolor: alpha('#38bdf8', 0.2),
                    },
                  },
                  '&:hover': {
                    bgcolor: 'rgba(148, 163, 184, 0.08)',
                  },
                }}
              >
                <ListItemIcon
                  sx={{
                    color: isActive ? 'primary.main' : 'text.secondary',
                    minWidth: 36,
                    '& svg': { fontSize: 20 },
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                <ListItemText
                  primary={item.text}
                  primaryTypographyProps={{
                    fontWeight: isActive ? 700 : 500,
                    fontSize: '0.9rem',
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      <Box
        sx={{
          p: 1.75,
          borderRadius: 2.5,
          bgcolor: 'rgba(15, 29, 49, 0.7)',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
          Active Workspace
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }} noWrap>
          {user?.projectName || 'SentinelX'}
        </Typography>
        <Chip
          icon={<DotIcon sx={{ fontSize: '10px !important' }} />}
          label="Kafka + ES Online"
          size="small"
          color="success"
          variant="outlined"
          sx={{ width: '100%', justifyContent: 'flex-start' }}
        />
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', width: '100%', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        sx={{
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          ml: { sm: `${drawerWidth}px` },
          bgcolor: alpha('#060d18', 0.82),
          borderBottom: '1px solid',
          borderColor: 'divider',
          boxShadow: 'none',
          backdropFilter: 'blur(12px)',
        }}
      >
        <Toolbar sx={{ gap: 1.5, minHeight: { xs: 60, sm: 68 }, px: { xs: 2, sm: 3 } }}>
          <IconButton
            color="inherit"
            edge="start"
            onClick={handleDrawerToggle}
            sx={{ display: { sm: 'none' }, bgcolor: 'rgba(148,163,184,0.08)', borderRadius: 2 }}
            aria-label="Open navigation menu"
          >
            <MenuIcon />
          </IconButton>

          <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {currentPage}
            </Typography>
            <Chip
              label={user?.projectName || 'Project'}
              size="small"
              variant="outlined"
              sx={{ display: { xs: 'none', sm: 'inline-flex' }, borderColor: 'divider' }}
            />
          </Box>

          <IconButton
            onClick={handleOpenIncidents}
            title="Live Alert Notifications"
            sx={{
              color: unreadAlerts > 0 ? 'error.main' : 'text.secondary',
              bgcolor: 'rgba(148,163,184,0.08)',
              borderRadius: 2.5,
            }}
          >
            <Badge badgeContent={unreadAlerts} color="error">
              <AlertsIcon fontSize="small" />
            </Badge>
          </IconButton>

          <div>
            <IconButton
              onClick={handleMenu}
              aria-label="Account menu"
              sx={{
                color: 'text.secondary',
                bgcolor: 'rgba(148,163,184,0.08)',
                borderRadius: 2.5,
                '&:hover': { color: 'primary.main' },
              }}
            >
              <AccountCircle fontSize="small" />
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleClose}
              PaperProps={{
                sx: { mt: 1.5, minWidth: 210, border: '1px solid', borderColor: 'divider', borderRadius: 3 },
              }}
            >
              <MenuItem
                disabled
                sx={{ opacity: '1 !important', borderBottom: '1px solid', borderColor: 'divider', mb: 1, display: 'block' }}
              >
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {user?.name || 'Engineer'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {(user?.role || 'engineer').toUpperCase()} &bull; {user?.projectName || 'SentinelX'}
                </Typography>
              </MenuItem>
              <MenuItem onClick={handleLogout} sx={{ gap: 1.5, color: 'error.light' }}>
                <LogoutIcon fontSize="small" />
                Log out
              </MenuItem>
            </Menu>
          </div>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { sm: drawerWidth }, flexShrink: { sm: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={handleDrawerToggle}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: 'block', sm: 'none' },
            '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth, borderRight: '1px solid rgba(148,163,184,0.14)' },
          }}
        >
          {drawer}
        </Drawer>
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', sm: 'block' },
            '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth, borderRight: '1px solid rgba(148,163,184,0.14)' },
          }}
          open
        >
          {drawer}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Toolbar sx={{ minHeight: { xs: 60, sm: 68 } }} />
        <Box sx={{ p: { xs: 2, sm: 3, md: 3.5 }, flexGrow: 1, maxWidth: '100%' }}>
          {children}
        </Box>
      </Box>

      <Snackbar
        open={Boolean(bannerAlert)}
        autoHideDuration={10000}
        onClose={() => setBannerAlert(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={() => setBannerAlert(null)}
          action={
            <Button color="inherit" size="small" onClick={handleOpenIncidents}>
              View
            </Button>
          }
          sx={{ width: '100%', boxShadow: 6, borderRadius: 2.5 }}
        >
          <strong>{bannerAlert?.rule_name}</strong> —{' '}
          {bannerAlert?.target_service || 'All Services'} ({bannerAlert?.triggered_count || ''}{' '}
          {bannerAlert?.log_level || 'errors'})
        </Alert>
      </Snackbar>
    </Box>
  );
}
