import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Admin from './pages/Admin.jsx';
import Data from './pages/Data.jsx';
import Incidents from './pages/Incidents.jsx';
import LiveEvents from './pages/LiveEvents.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Reports from './pages/Reports.jsx';
import ResponseCenter from './pages/ResponseCenter.jsx';
import Signup from './pages/Signup.jsx';

// Loaded on demand: the graph library is by far the largest dependency.
const IncidentDetail = lazy(() => import('./pages/IncidentDetail.jsx'));

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route element={<Layout />}>
        <Route path="/overview" element={<Overview />} />
        <Route path="/live" element={<LiveEvents />} />
        <Route path="/response" element={<ResponseCenter />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/data" element={<Data />} />
        {['/sources', '/upload', '/connectors'].map((old) => (
          <Route key={old} path={old} element={<Navigate to="/data" replace />} />
        ))}
        <Route path="/admin" element={<Admin />} />
        <Route path="/incidents" element={<Incidents />} />
        <Route
          path="/incidents/:incidentId"
          element={
            <Suspense fallback={<p className="text-slate-400">Loading…</p>}>
              <IncidentDetail />
            </Suspense>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/overview" replace />} />
    </Routes>
  );
}
