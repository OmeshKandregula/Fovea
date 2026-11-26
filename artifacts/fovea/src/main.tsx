import { createRoot } from 'react-dom/client';

import App from './App';
import { initInstallPrompt } from './lib/install';

import './index.css';

initInstallPrompt();

createRoot(document.getElementById('root')!).render(<App />);
