import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Icon, ToastHost } from './components/ui';
import Dashboard from './pages/Dashboard';
import Today from './pages/Today';
import Week from './pages/Week';
import Routines from './pages/Routines';
import FoodPage from './pages/Food';
import WeightPage from './pages/Weight';
import JournalPage from './pages/Journal';
import NotesPage from './pages/Notes';
import Settings from './pages/Settings';
import More from './pages/More';
import Setup from './pages/Setup';
import Training from './pages/Training';
import Finance from './pages/Finance';

export default function App() {
  return (
    <HashRouter>
      <main className="app">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/today" element={<Today />} />
          <Route path="/week" element={<Week />} />
          <Route path="/routines" element={<Routines />} />
          <Route path="/food" element={<FoodPage />} />
          <Route path="/weight" element={<WeightPage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/more" element={<More />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/training" element={<Training />} />
          <Route path="/finance" element={<Finance />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
      <nav className="nav">
        <div className="nav-inner">
          <NavLink to="/" end>{Icon.home}Home</NavLink>
          <NavLink to="/today">{Icon.check}Today</NavLink>
          <NavLink to="/food">{Icon.food}Food</NavLink>
          <NavLink to="/training">{Icon.train}Train</NavLink>
          <NavLink to="/journal">{Icon.journal}Journal</NavLink>
          <NavLink to="/more">{Icon.more}More</NavLink>
        </div>
      </nav>
      <ToastHost />
    </HashRouter>
  );
}
