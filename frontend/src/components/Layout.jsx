import { useHashRoute, navigate } from '../hooks/useHashRoute';

const NAV_ITEMS = [
  { route: '/dashboard', label: 'Dashboard', icon: '📊' },
  { route: '/devices', label: 'Devices', icon: '🖧' },
  { route: '/incidents', label: 'Incidents', icon: '⚠️' },
  { route: '/reports', label: 'Reports', icon: '📈' },
];

export default function Layout({ user, connected, onLogout, children }) {
  const route = useHashRoute();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      <aside className="w-56 bg-slate-900 border-r border-slate-800 flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <div className="text-lg font-bold text-emerald-400">CampusWatch</div>
          <div className="text-[11px] text-slate-500">Network Monitoring</div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.route}
              onClick={() => navigate(item.route)}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition ${
                route.startsWith(item.route)
                  ? 'bg-emerald-600/20 text-emerald-300'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="mr-2">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-slate-800 text-xs text-slate-500">
          <div className="flex items-center gap-2 mb-2">
            <span className={`inline-block w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`} />
            {connected ? 'Live feed connected' : 'Live feed disconnected'}
          </div>
          <div className="truncate">{user?.name}</div>
          <div className="truncate text-slate-600">{user?.email}</div>
          <div className="mt-1">
            <span className="inline-block px-2 py-0.5 rounded bg-slate-800 text-emerald-400 capitalize">{user?.role}</span>
          </div>
          <button onClick={onLogout} className="mt-3 text-red-400 hover:text-red-300 w-full text-left">
            Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 p-6 overflow-y-auto">{children}</main>
    </div>
  );
}
