import { useEffect } from 'react';
import { Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import Home from './pages/Home.jsx';
import JoinPage from './pages/JoinPage.jsx';
import GroupShell from './pages/GroupShell.jsx';
import ForYou from './pages/ForYou.jsx';
import { MainQuestsPage, SideQuestsPage, QuestLogPage, MoneyPage, MembersPage } from './pages/TabPages.jsx';
import MainQuestForm from './pages/MainQuestForm.jsx';
import CouncilForm from './pages/CouncilForm.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import RoundPage from './pages/RoundPage.jsx';
import PitchPage from './pages/PitchPage.jsx';
import RoundForm from './pages/RoundForm.jsx';
import PitchForm from './pages/PitchForm.jsx';
import QuestForm from './pages/QuestForm.jsx';

/** Moves focus to the main region on navigation so screen readers announce the new page. */
function RouteFocus() {
  const { pathname } = useLocation();
  useEffect(() => {
    const main = document.getElementById('main');
    if (main) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <RouteFocus />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/join/:code" element={<JoinPage />} />
        <Route path="/g/:groupId" element={<GroupShell />}>
          <Route index element={<ForYou />} />
          <Route path="main" element={<MainQuestsPage />} />
          <Route path="main/new" element={<MainQuestForm />} />
          <Route path="main/:questId/edit" element={<MainQuestForm />} />
          <Route path="side-quests" element={<SideQuestsPage />} />
          <Route path="quest-log" element={<QuestLogPage />} />
          <Route path="councils/new" element={<CouncilForm />} />
          <Route path="votes" element={<Navigate to="../side-quests" replace />} />
          <Route path="plans" element={<Navigate to="../side-quests" replace />} />
          <Route path="money" element={<MoneyPage />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="rounds/new" element={<RoundForm />} />
          <Route path="rounds/:roundId" element={<RoundPage />} />
          <Route path="rounds/:roundId/edit" element={<RoundForm />} />
          <Route path="rounds/:roundId/pitches/new" element={<PitchForm />} />
          <Route path="rounds/:roundId/pitches/:pitchId" element={<PitchPage />} />
          <Route path="rounds/:roundId/pitches/:pitchId/edit" element={<PitchForm />} />
          <Route path="quests/new" element={<QuestForm />} />
          <Route path="quests/:questId/edit" element={<QuestForm />} />
        </Route>
        <Route path="*" element={
          <main id="main" tabIndex={-1} className="page narrow">
            <h1>Page not found</h1>
            <p>That page is off the map. <Link to="/">Return to the start</Link>.</p>
          </main>
        } />
      </Routes>
    </>
  );
}
