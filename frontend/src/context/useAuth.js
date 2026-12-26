import { useContext } from 'react';
import { AuthContext } from './authContextInstance';

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth phai duoc su dung ben trong AuthProvider');
  }
  return ctx;
}
