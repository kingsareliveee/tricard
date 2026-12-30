import React, { Suspense, lazy, useState } from 'react';
import { CircuitProject } from './types/circuit';
import { ProjectTemplate, createEmptyProject } from './data/templates';
import { loadCurrentProject, parseProjectJson } from './utils/projectStorage';
import { HomePage } from './components/HomePage';

// Lazy-load heavy views so the homepage loads and runs instantly
const SimulatorIDE = lazy(() =>
  import('./components/SimulatorIDE').then((m) => ({ default: m.SimulatorIDE }))
);
const LearnPage = lazy(() =>
  import('./components/LearnPage').then((m) => ({ default: m.LearnPage }))
);

export const App: React.FC = () => {
  const [view, setView] = useState<'home' | 'simulator' | 'learn'>('home');
  const [project, setProject] = useState<CircuitProject>(() => createEmptyProject('Untitled'));
  const [initialViewMode, setInitialViewMode] = useState<'2d' | '3d'>('2d');
  const [initialCat, setInitialCat] = useState<string>('All');

  const handleOpenSimulator = (
    template?: ProjectTemplate,
    mode: '2d' | '3d' = '2d',
    focusCategory = 'All'
  ) => {
    setProject(template ? structuredClone(template) : createEmptyProject('Untitled'));
    setInitialViewMode(mode);
    setInitialCat(focusCategory);
    setView('simulator');
    window.scrollTo(0, 0);
  };

  const handleImportJson = (file: File) => {
    file.text().then((txt) => {
      const parsed = parseProjectJson(txt);
      if (parsed) {
        setProject(parsed);
        setInitialViewMode('2d');
        setView('simulator');
        window.scrollTo(0, 0);
      } else {
        alert('Could not parse JSON file as a TRICARD V4 project.');
      }
    });
  };

  const handleResumeLast = () => {
    const saved = loadCurrentProject();
    if (!saved) return;
    setProject(saved);
    setInitialViewMode('2d');
    setView('simulator');
    window.scrollTo(0, 0);
  };

  const handleOpenLearn = () => {
    setView('learn');
    window.scrollTo(0, 0);
  };

  if (view === 'home') {
    const lastProject = loadCurrentProject();
    const hasResume = Boolean(
      lastProject && (lastProject.components.length > 0 || lastProject.wires.length > 0)
    );
    return (
      <HomePage
        onOpenSimulator={handleOpenSimulator}
        onOpenLearn={handleOpenLearn}
        onImportJson={handleImportJson}
        onResumeProject={hasResume ? handleResumeLast : undefined}
      />
    );
  }

  if (view === 'learn') {
    return (
      <Suspense
        fallback={
          <div
            style={{
              width: '100vw',
              height: '100vh',
              background: '#08090D',
              color: '#9699A5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: 12,
            }}
          >
            Loading Learn from Basic...
          </div>
        }
      >
        <LearnPage
          onGoHome={() => setView('home')}
          onOpenSimulator={(tpl, mode = '3d') => handleOpenSimulator(tpl, mode)}
        />
      </Suspense>
    );
  }

  return (
    <Suspense
      fallback={
        <div
          style={{
            width: '100vw',
            height: '100vh',
            background: '#08090D',
            color: '#9699A5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 12,
          }}
        >
          Loading TRICARD V4 Simulator...
        </div>
      }
    >
      <SimulatorIDE
        project={project}
        onChangeProject={setProject}
        onGoHome={() => setView('home')}
        onOpenLearn={handleOpenLearn}
        initialViewMode={initialViewMode}
        initialCategory={initialCat}
      />
    </Suspense>
  );
};

export default App;
