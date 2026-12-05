import React, { createContext, useState, useContext, useEffect } from 'react';

const BaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('sentinelx_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const isAuthenticated = Boolean(user);

  const login = (userData) => {
    setUser(userData);
    try {
      localStorage.setItem('sentinelx_user', JSON.stringify(userData));
    } catch {
      // storage error fallback
    }
  };

  const logout = () => {
    setUser(null);
    try {
      localStorage.removeItem('sentinelx_user');
    } catch {
      // storage error fallback
    }
    fetch(`${BaseUrl}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
  };

  useEffect(() => {
    let hasCachedUser = false;
    try {
      hasCachedUser = Boolean(localStorage.getItem('sentinelx_user'));
    } catch {
      return;
    }
    if (!hasCachedUser) return;

    let active = true;

    fetch(`${BaseUrl}/api/auth/me`, { credentials: 'include' })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          setUser(null);
          try {
            localStorage.removeItem('sentinelx_user');
          } catch {
            // storage error fallback
          }
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data?.user && active) {
            setUser(data.user);
            try {
              localStorage.setItem('sentinelx_user', JSON.stringify(data.user));
            } catch {
              // storage error fallback
            }
          }
        }
      })
      .catch(() => {
        // Keep cached state if server is temporarily unreachable
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider value={{ isAuthenticated, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
