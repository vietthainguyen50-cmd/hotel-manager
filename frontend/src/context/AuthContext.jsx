import { useEffect, useState } from 'react';
import api from '../services/api';
import { AuthContext } from './authContextInstance';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('hotel_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('hotel_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('hotel_token')));

  useEffect(() => {
    let cancelled = false;

    async function verifySession() {
      const savedToken = localStorage.getItem('hotel_token');
      if (!savedToken) {
        setLoading(false);
        return;
      }

      try {
        const res = await api.get('/auth/me');
        if (!cancelled) {
          setUser(res.data.user);
          localStorage.setItem('hotel_user', JSON.stringify(res.data.user));
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem('hotel_token');
          localStorage.removeItem('hotel_user');
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    verifySession();

    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener('hotel:unauthorized', handleUnauthorized);

    return () => {
      cancelled = true;
      window.removeEventListener('hotel:unauthorized', handleUnauthorized);
    };
  }, []);

  const persistAuth = (newToken, newUser) => {
    localStorage.setItem('hotel_token', newToken);
    localStorage.setItem('hotel_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    persistAuth(res.data.token, res.data.user);
    return res.data.user;
  };

  const loginWithGoogle = async (credential) => {
    const res = await api.post('/auth/google', { credential });
    persistAuth(res.data.token, res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    persistAuth(res.data.token, res.data.user);
    return res.data.user;
  };

  const logout = () => {
    const currentToken = localStorage.getItem('hotel_token');
    if (currentToken) {
      api
        .post(
          '/auth/logout',
          {},
          { headers: { Authorization: `Bearer ${currentToken}` } }
        )
        .catch(() => {});
    }
    localStorage.removeItem('hotel_token');
    localStorage.removeItem('hotel_user');
    setToken(null);
    setUser(null);
  };

  const updateToken = (newToken) => {
    if (!newToken) return;
    localStorage.setItem('hotel_token', newToken);
    setToken(newToken);
  };

  const updateUser = (updatedUser) => {
    localStorage.setItem('hotel_user', JSON.stringify(updatedUser));
    setUser(updatedUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(user && token),
        isAdmin: user?.role === 'admin',
        isStaff: user?.role === 'staff',
        canAccessDashboard: user?.role === 'admin' || user?.role === 'staff',
        login,
        loginWithGoogle,
        register,
        logout,
        updateToken,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
