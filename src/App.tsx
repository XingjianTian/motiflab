import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useMessages } from './i18n'
import { AppShell } from './components/AppShell'
import { ToastProvider } from './components/Toaster'
import { SettingsProvider } from './context/SettingsContext'
import { JobsProvider } from './context/JobsContext'
import { StudioProvider } from './context/StudioContext'

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const ImportPage = lazy(() => import('./pages/ImportPage').then((module) => ({ default: module.ImportPage })))
const LearnPage = lazy(() => import('./pages/LearnPage').then((module) => ({ default: module.LearnPage })))
const LibraryPage = lazy(() => import('./pages/LibraryPage').then((module) => ({ default: module.LibraryPage })))
const PracticePage = lazy(() => import('./pages/PracticePage').then((module) => ({ default: module.PracticePage })))
const StudioPage = lazy(() => import('./pages/StudioPage').then((module) => ({ default: module.StudioPage })))
const DevicesPage = lazy(() => import('./pages/DevicesPage').then((module) => ({ default: module.DevicesPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const TheoryPage = lazy(() => import('./pages/TheoryPage').then((module) => ({ default: module.TheoryPage })))

export default function App() {
  const m = useMessages()
  return (
    <HashRouter>
      <SettingsProvider>
      <ToastProvider>
      <StudioProvider>
      <JobsProvider>
        <Suspense fallback={<div className="route-loading"><span className="brand-glyph"><i /><i /><i /><i /></span><p>{m.common.loadingApp}</p></div>}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="learn" element={<LearnPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="import" element={<ImportPage />} />
            <Route path="practice" element={<PracticePage />} />
            <Route path="practice/:songId" element={<PracticePage />} />
            <Route path="studio" element={<StudioPage />} />
            <Route path="theory" element={<TheoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="devices" element={<DevicesPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        </Suspense>
      </JobsProvider>
      </StudioProvider>
      </ToastProvider>
      </SettingsProvider>
    </HashRouter>
  )
}
