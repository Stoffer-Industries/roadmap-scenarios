import { Outlet, NavLink } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ListBulletIcon, CalendarIcon, ChartBarIcon, Cog6ToothIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline'
import { scenariosApi } from '../api'
import { useAppStore } from '../store'
import ScenarioSelector from './common/ScenarioSelector'
import { useEffect } from 'react'

const navItems = [
  { to: '/list', label: 'List', icon: ListBulletIcon },
  { to: '/calendar', label: 'Calendar', icon: CalendarIcon },
  { to: '/overview', label: 'Overview', icon: ChartBarIcon },
  { to: '/import', label: 'Import', icon: ArrowUpTrayIcon },
  { to: '/settings', label: 'Settings', icon: Cog6ToothIcon },
]

export default function Layout() {
  const { currentScenarioId, setCurrentScenarioId } = useAppStore()
  
  const { data: scenarios } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  })

  // Set default scenario on load
  useEffect(() => {
    if (scenarios && scenarios.length > 0 && !currentScenarioId) {
      const defaultScenario = scenarios.find(s => s.isDefault) || scenarios[0]
      setCurrentScenarioId(defaultScenario.id)
    }
  }, [scenarios, currentScenarioId, setCurrentScenarioId])

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-8">
            <h1 className="text-xl font-semibold text-gray-900">
              Roadmap Scenarios
            </h1>
            <nav className="flex gap-1" data-testid="main-nav">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  data-testid={`nav-${to.slice(1)}`}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-primary-100 text-primary-700'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`
                  }
                >
                  <Icon className="w-5 h-5" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <ScenarioSelector />
        </div>
      </header>
      <main className="flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}
