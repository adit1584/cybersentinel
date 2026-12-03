import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Connectors from './pages/Connectors.jsx';
import Incidents from './pages/Incidents.jsx';
import LiveEvents from './pages/LiveEvents.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Reports from './pages/Reports.jsx';
import ResponseCenter from './pages/ResponseCenter.jsx';

// Loaded on demand: the graph library is by far the largest dependency.
const IncidentDetail = lazy(() => import('./pages/IncidentDetail.jsx'));

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route path="/overview" element={<Overview />} />
        <Route path="/live" element={<LiveEvents />} />
        <Route path="/response" element={<ResponseCenter />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/connectors" element={<Connectors />} />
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
      <Route path="*" element={<Navigate to="/live" replace />} />
    </Routes>
  );
}
