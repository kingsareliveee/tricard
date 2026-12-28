import React, { Suspense, lazy, useState } from 'react';
import { CircuitProject } from './types/circuit';
import { ProjectTemplate, create555CounterTemplate, createEmptyProject } from './data/templates';
import { HomePage } from './components/HomePage';

// Lazy-load the full Simulator IDE chunk so the homepage loads and runs instantly
const SimulatorIDE = lazy(() =>
  import('./components/SimulatorIDE').then((m) => ({ default: m.SimulatorIDE }))
);

export const App: React.FC = () => {
  const [view, setView] = useState<'home' | 'simulator'>('home');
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
      try {
        const parsed = JSON.parse(txt) as CircuitProject;
        if (parsed.components && parsed.wires) {
          setProject(parsed);
          setInitialViewMode('2d');
          setView('simulator');
        }
      } catch {
        alert('Could not parse JSON file as a TRICARD V4 project.');
      }
    });
  };

  if (view === 'home') {
    return <HomePage onOpenSimulator={handleOpenSimulator} onImportJson={handleImportJson} />;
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
        initialViewMode={initialViewMode}
        initialCategory={initialCat}
      />
    </Suspense>
  );
};

export default App;
