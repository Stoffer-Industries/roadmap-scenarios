import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import ListView from './components/ListView'
import CalendarView from './components/CalendarView'
import QuarterlyOverview from './components/QuarterlyOverview'
import Settings from './components/Settings'
import Import from './components/Import'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/list" replace />} />
        <Route path="list" element={<ListView />} />
        <Route path="calendar" element={<CalendarView />} />
        <Route path="overview" element={<QuarterlyOverview />} />
        <Route path="settings" element={<Settings />} />
        <Route path="import" element={<Import />} />
      </Route>
    </Routes>
  )
}

export default App
