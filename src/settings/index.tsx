import React from 'react';
import { createRoot } from 'react-dom/client';
import '@jappyjan/even-realities-ui/styles.css';
import { SettingsApp } from './SettingsApp';

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <SettingsApp />
    </React.StrictMode>
  );
}
