import { API_URL, getBackendHealth } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const health = await getBackendHealth();
  const dbStatus = health?.info?.database?.status;
  const online = health?.status === 'ok';

  return (
    <main>
      <h1>Flowboard</h1>
      <p className="subtitle">
        Multi-tenant project tracker with realtime collaboration and AI.
      </p>

      <div className="card">
        <div className="status">
          <span className={`dot ${online ? 'ok' : 'bad'}`} />
          {online ? 'Backend online' : 'Backend unreachable'}
        </div>
        <p style={{ color: 'var(--muted)', marginTop: 12, marginBottom: 0 }}>
          API: <code>{API_URL}</code>
          {dbStatus && (
            <>
              {' · '}database: <strong>{dbStatus}</strong>
            </>
          )}
        </p>
      </div>

      <div className="card">
        <strong>Milestone M1 — Tenancy, Auth &amp; RBAC</strong>
        <p style={{ color: 'var(--muted)', marginBottom: 12 }}>
          Multi-tenant signup, JWT auth with refresh rotation, role-based access,
          teams, and email invites — with structural cross-tenant isolation.
        </p>
        <p style={{ marginBottom: 0 }}>
          <a href="/dashboard">Open the dashboard →</a>
        </p>
      </div>
    </main>
  );
}
