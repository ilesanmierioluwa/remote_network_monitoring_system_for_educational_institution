import { useState } from 'react';
import { useSocket } from './hooks/useSocket';
import { useHashRoute, navigate } from './hooks/useHashRoute';
import { isAuthenticated, getUser, clearAuth } from './services/api';
import Login from './components/Login';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Devices from './pages/Devices';
import Incidents from './pages/Incidents';
import Reports from './pages/Reports';

export default function App() {
  const route = useHashRoute();
  const { socket, connected } = useSocket();
  const [loggedIn, setLoggedIn] = useState(isAuthenticated());
  const [user, setUser] = useState(getUser());

  if (!loggedIn) {
    return (
      <Login
        onLogin={() => {
          setLoggedIn(true);
          setUser(getUser());
          navigate('/dashboard');
        }}
      />
    );
  }

  let page;
  if (route.startsWith('/devices')) page = <Devices socket={socket} />;
  else if (route.startsWith('/incidents')) page = <Incidents socket={socket} />;
  else if (route.startsWith('/reports')) page = <Reports />;
  else page = <Dashboard socket={socket} />;

  return (
    <Layout
      user={user}
      connected={connected}
      onLogout={() => {
        clearAuth();
        setLoggedIn(false);
        navigate('/login');
      }}
    >
      {page}
    </Layout>
  );
}
