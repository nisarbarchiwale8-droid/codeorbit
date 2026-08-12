import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Room from './pages/Room.jsx';

function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <FullscreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function FullscreenLoader() {
  return (
    <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-400">
      <div className="animate-pulse text-sm tracking-wide">Loading CodeOrbit…</div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/reset" element={<ForgotPassword />} />
      <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
      <Route path="/room/:roomId" element={<RequireAuth><Room /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
