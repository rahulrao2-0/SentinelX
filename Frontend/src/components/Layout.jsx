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
  alpha,
} from '@mui/material';
import {
  Menu as MenuIcon,
  Dashboard as DashboardIcon,
  Search as SearchIcon,
  NotificationsActive as AlertsIcon,
  BugReport as DebugIcon,
  AccountCircle,
} from '@mui/icons-material';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const drawerWidth = 240;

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

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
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
    <Box sx={{ height: '100%', bgcolor: 'background.paper', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ my: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 32, height: 32, borderRadius: 1.5,
            bgcolor: 'primary.main', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 15px rgba(51, 153, 255, 0.5)',
          }}>
            <Typography variant="h6" sx={{ color: '#fff', fontWeight: 'bold', lineHeight: 1 }}>S</Typography>
          </Box>
          <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: '0.5px' }}>
            SentinelX
          </Typography>
        </Box>
      </Toolbar>
      <Divider sx={{ mb: 2, mx: 2 }} />
      <List sx={{ px: 2 }}>
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <ListItem key={item.text} disablePadding sx={{ mb: 0.5 }}>
              <ListItemButton
                selected={isActive}
                onClick={() => {
                  if (item.path === '/') setUnreadAlerts(0);
                  navigate(item.path);
                  setMobileOpen(false);
                }}
                sx={{
                  py: 0.5, px: 1.5,
                  borderRadius: 1,
                  '&.Mui-selected': {
                    bgcolor: (theme) => alpha(theme.palette.primary.main, 0.15),
                    color: 'primary.main',
                    '&:hover': {
                      bgcolor: (theme) => alpha(theme.palette.primary.main, 0.25),
                    },
                  },
                  '&:hover': {
                    bgcolor: 'rgba(255,255,255,0.05)',
                  },
                }}
              >
                <ListItemIcon sx={{
                  color: isActive ? 'primary.main' : 'text.secondary',
                  minWidth: 28,
                  '& svg': { fontSize: 18 },
                }}>
                  {item.icon}
                </ListItemIcon>
                <ListItemText
                  primary={item.text}
                  primaryTypographyProps={{
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '0.75rem',
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        sx={{
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          ml: { sm: `${drawerWidth}px` },
          bgcolor: 'background.default',
          borderBottom: 1,
          borderColor: 'divider',
          boxShadow: 'none',
          backdropFilter: 'blur(8px)',
          backgroundColor: (theme) => alpha(theme.palette.background.default, 0.8),
        }}
      >
        <Toolbar>
          <IconButton
            color="inherit"
            edge="start"
            onClick={handleDrawerToggle}
            sx={{ mr: 2, display: { sm: 'none' } }}
          >
            <MenuIcon />
          </IconButton>
          <Box sx={{ flexGrow: 1 }} />
          <IconButton
            size="large"
            onClick={handleOpenIncidents}
            title="Live Alert Notifications"
            sx={{ color: unreadAlerts > 0 ? 'error.main' : 'text.secondary', mr: 0.5 }}
          >
            <Badge badgeContent={unreadAlerts} color="error">
              <AlertsIcon />
            </Badge>
          </IconButton>
          <div>
            <IconButton
              size="large"
              onClick={handleMenu}
              sx={{ color: 'text.secondary', '&:hover': { color: 'primary.main' } }}
            >
              <AccountCircle />
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleClose}
              PaperProps={{
                sx: { mt: 1.5, minWidth: 150, border: '1px solid', borderColor: 'divider' },
              }}
            >
              <MenuItem disabled sx={{ opacity: '1 !important', borderBottom: '1px solid', borderColor: 'divider', mb: 1, display: 'block' }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{user?.name || 'Engineer'}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Role: {user?.role || 'engineer'} &bull; {user?.projectName || 'Local Mart'}
                </Typography>
              </MenuItem>
              <MenuItem onClick={handleLogout}>Log out</MenuItem>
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
            '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth, borderRight: 'none' },
          }}
        >
          {drawer}
        </Drawer>
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', sm: 'block' },
            '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth, borderRight: '1px solid', borderColor: 'divider' },
          }}
          open
        >
          {drawer}
        </Drawer>
      </Box>

      <Box component="main" sx={{ flexGrow: 1, p: 1, width: { sm: `calc(100% - ${drawerWidth}px)` }, display: 'flex', flexDirection: 'column' }}>
        <Toolbar />
        {children}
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
          sx={{ width: '100%', boxShadow: 6 }}
        >
          <strong>{bannerAlert?.rule_name}</strong> —{' '}
          {bannerAlert?.target_service || 'All Services'} ({bannerAlert?.triggered_count || ''}{' '}
          {bannerAlert?.log_level || 'errors'})
        </Alert>
      </Snackbar>
    </Box>
  );
}
