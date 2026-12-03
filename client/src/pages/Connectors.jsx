import { useQuery } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import GitHubCard from '../components/connectors/GitHubCard.jsx';
import RunbookCard from '../components/connectors/RunbookCard.jsx';
import SyntheticCard from '../components/connectors/SyntheticCard.jsx';
import ThresholdsCard from '../components/connectors/ThresholdsCard.jsx';
import UploadCard from '../components/connectors/UploadCard.jsx';
import UsersCard from '../components/connectors/UsersCard.jsx';
import { ErrorNote } from '../components/ui.jsx';
import { api } from '../lib/api.js';

export default function Connectors() {
  const { user } = useOutletContext();
  const query = useQuery({
    queryKey: ['connectors'],
    queryFn: () => api('/connectors'),
    refetchInterval: 5000,
  });

  if (query.isPending) return <p className="text-slate-400">Loading…</p>;
  if (!query.data) return <ErrorNote error={query.error} />;
  const { connectors, builtins } = query.data;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-3">
      <GitHubCard connectors={connectors} isAdmin={user.role === 'admin'} />
      <SyntheticCard stats={builtins.synthetic} isAdmin={user.role === 'admin'} />
      <UploadCard stats={builtins.upload} />
      <RunbookCard />
      {user.role === 'admin' && <UsersCard />}
      {user.role === 'admin' && <ThresholdsCard />}
    </div>
  );
}
