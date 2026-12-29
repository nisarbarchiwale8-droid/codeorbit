import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Room from './pages/Room.jsx';
import PathHome from './pages/path/PathHome.jsx';
import PathCourse from './pages/path/PathCourse.jsx';
import PathModule from './pages/path/PathModule.jsx';
import PathUnit from './pages/path/PathUnit.jsx';
import PathReview from './pages/path/PathReview.jsx';
import CareerHome, { CareerTrackPage } from './pages/career/Career.jsx';
import { LearnHub, MockTestPage, RevisionPage, LabsPage, VivaPage, LongAnswerPage } from './pages/learn/Learn.jsx';
import Visualizer from './pages/learn/Visualizer.jsx';
import ClassesHome, { ClassPage } from './pages/classes/Classes.jsx';
import {
  PlacementHub, AptitudePage, AptitudeTopicPage, DsaPage, CodingRoundPage, InterviewPage, PortfolioEditPage, PublicPortfolioPage, HigherStudiesPage
} from './pages/placement/Placement.jsx';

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
      <Route path="/path" element={<RequireAuth><PathHome /></RequireAuth>} />
      <Route path="/path/review" element={<RequireAuth><PathReview /></RequireAuth>} />
      <Route path="/path/:code" element={<RequireAuth><PathCourse /></RequireAuth>} />
      <Route path="/path/:code/:n" element={<RequireAuth><PathModule /></RequireAuth>} />
      <Route path="/path/:code/:n/:u" element={<RequireAuth><PathUnit /></RequireAuth>} />
      <Route path="/career" element={<RequireAuth><CareerHome /></RequireAuth>} />
      <Route path="/career/track/:id" element={<RequireAuth><CareerTrackPage /></RequireAuth>} />
      <Route path="/learn" element={<RequireAuth><LearnHub /></RequireAuth>} />
      <Route path="/learn/mock/:code" element={<RequireAuth><MockTestPage /></RequireAuth>} />
      <Route path="/learn/revision" element={<RequireAuth><RevisionPage /></RequireAuth>} />
      <Route path="/learn/labs/:code" element={<RequireAuth><LabsPage /></RequireAuth>} />
      <Route path="/learn/viva/:code/:source/:index" element={<RequireAuth><VivaPage /></RequireAuth>} />
      <Route path="/learn/long/:code/:n" element={<RequireAuth><LongAnswerPage /></RequireAuth>} />
      <Route path="/learn/visualize" element={<RequireAuth><Visualizer /></RequireAuth>} />
      <Route path="/classes" element={<RequireAuth><ClassesHome /></RequireAuth>} />
      <Route path="/classes/:id" element={<RequireAuth><ClassPage /></RequireAuth>} />
      <Route path="/placement" element={<RequireAuth><PlacementHub /></RequireAuth>} />
      <Route path="/placement/aptitude" element={<RequireAuth><AptitudePage /></RequireAuth>} />
      <Route path="/placement/aptitude/:topic" element={<RequireAuth><AptitudeTopicPage /></RequireAuth>} />
      <Route path="/placement/dsa" element={<RequireAuth><DsaPage /></RequireAuth>} />
      <Route path="/placement/coding" element={<RequireAuth><CodingRoundPage /></RequireAuth>} />
      <Route path="/placement/interview" element={<RequireAuth><InterviewPage /></RequireAuth>} />
      <Route path="/placement/portfolio" element={<RequireAuth><PortfolioEditPage /></RequireAuth>} />
      <Route path="/placement/higher-studies" element={<RequireAuth><HigherStudiesPage /></RequireAuth>} />
      <Route path="/p/:slug" element={<PublicPortfolioPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
