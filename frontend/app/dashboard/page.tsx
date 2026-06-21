'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  authApi,
  CurrentUser,
  invitesApi,
  Team,
  teamsApi,
  tokenStore,
} from '@/lib/api';

type Mode = 'login' | 'signup';

export default function Dashboard() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    if (!tokenStore.access) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setUser(await authApi.me());
    } catch {
      tokenStore.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  if (loading) return <main>Loading…</main>;

  return (
    <main>
      <h1>Flowboard</h1>
      <p className="subtitle">Identity &amp; access (M1)</p>
      {error && (
        <div className="card" style={{ borderColor: 'var(--bad)' }}>
          {error}
        </div>
      )}
      {user ? (
        <SignedIn
          user={user}
          onSignOut={async () => {
            await authApi.logout();
            setUser(null);
          }}
          onError={setError}
        />
      ) : (
        <AuthForms onAuthed={refreshMe} onError={setError} />
      )}
    </main>
  );
}

function AuthForms({
  onAuthed,
  onError,
}: {
  onAuthed: () => void;
  onError: (m: string | null) => void;
}) {
  const [mode, setMode] = useState<Mode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    try {
      if (mode === 'signup') {
        await authApi.signup({ email, password, name, orgName });
      } else {
        await authApi.login({ email, password });
      }
      onAuthed();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Something went wrong');
    }
  };

  return (
    <div className="card">
      <div className="status" style={{ marginBottom: 16, gap: 16 }}>
        <button onClick={() => setMode('signup')} disabled={mode === 'signup'}>
          Sign up
        </button>
        <button onClick={() => setMode('login')} disabled={mode === 'login'}>
          Log in
        </button>
      </div>
      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        {mode === 'signup' && (
          <>
            <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
            <input placeholder="Organization name" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          </>
        )}
        <input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit">{mode === 'signup' ? 'Create account' : 'Log in'}</button>
      </form>
    </div>
  );
}

function SignedIn({
  user,
  onSignOut,
  onError,
}: {
  user: CurrentUser;
  onSignOut: () => void;
  onError: (m: string | null) => void;
}) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamName, setTeamName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const isManager = user.role === 'owner' || user.role === 'admin';

  const loadTeams = useCallback(async () => {
    try {
      setTeams(await teamsApi.list());
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Failed to load teams');
    }
  }, [onError]);

  useEffect(() => {
    void loadTeams();
  }, [loadTeams]);

  return (
    <>
      <div className="card">
        <div className="status">
          <span className="dot ok" /> {user.name} · {user.email}
        </div>
        <p style={{ color: 'var(--muted)', marginBottom: 0 }}>
          Org <strong>{user.org.name}</strong> · role <strong>{user.role}</strong>
          {'  '}
          <a style={{ marginLeft: 12 }} href="/board">Open board →</a>
          <button style={{ marginLeft: 12 }} onClick={onSignOut}>Sign out</button>
        </p>
      </div>

      <div className="card">
        <strong>Teams</strong>
        <ul>
          {teams.map((t) => (
            <li key={t.id}>{t.name}</li>
          ))}
          {teams.length === 0 && <li style={{ color: 'var(--muted)' }}>No teams yet</li>}
        </ul>
        {isManager && (
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={async (e) => {
              e.preventDefault();
              onError(null);
              try {
                await teamsApi.create(teamName);
                setTeamName('');
                await loadTeams();
              } catch (err) {
                onError(err instanceof ApiError ? err.message : 'Failed');
              }
            }}
          >
            <input placeholder="New team name" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
            <button type="submit">Add</button>
          </form>
        )}
      </div>

      {isManager && (
        <div className="card">
          <strong>Invite a teammate</strong>
          <form
            style={{ display: 'flex', gap: 8, marginTop: 8 }}
            onSubmit={async (e) => {
              e.preventDefault();
              onError(null);
              try {
                const invite = await invitesApi.create(inviteEmail);
                setInviteToken(invite.token ?? null);
                setInviteEmail('');
              } catch (err) {
                onError(err instanceof ApiError ? err.message : 'Failed');
              }
            }}
          >
            <input placeholder="email@example.com" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
            <button type="submit">Invite</button>
          </form>
          {inviteToken && (
            <p style={{ color: 'var(--muted)', wordBreak: 'break-all' }}>
              Invite token (share the link): <code>{inviteToken}</code>
            </p>
          )}
        </div>
      )}
    </>
  );
}
