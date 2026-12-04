import { Navigate, useOutletContext } from 'react-router-dom';
import ThresholdsCard from '../components/connectors/ThresholdsCard.jsx';
import UsersCard from '../components/connectors/UsersCard.jsx';
import { Chip, PageHeader } from '../components/ui.jsx';

/** Admin-only settings: people and detection thresholds. Analysts are sent to the overview. */
export default function Admin() {
  const { user } = useOutletContext();
  if (user.role !== 'admin') return <Navigate to="/overview" replace />;

  return (
    <>
      <PageHeader
        eyebrow={<Chip tone="cyan">Admins only</Chip>}
        title="Admin"
        description="Manage who can use the console and how sensitive detection is. Uploads, the demo stream and GitHub are under Data."
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
        <UsersCard me={user} />
        <ThresholdsCard />
      </div>
    </>
  );
}
