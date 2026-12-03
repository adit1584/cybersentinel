import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Connectors from './pages/Connectors.jsx';
import LiveEvents from './pages/LiveEvents.jsx';
import Login from './pages/Login.jsx';
import Placeholder from './pages/Placeholder.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route path="/live" element={<LiveEvents />} />
        <Route path="/connectors" element={<Connectors />} />
        <Route path="/incidents" element={<Placeholder title="Incidents" />} />
      </Route>
      <Route path="*" element={<Navigate to="/live" replace />} />
    </Routes>
  );
}
