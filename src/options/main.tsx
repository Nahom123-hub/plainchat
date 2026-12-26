import { createRoot } from 'react-dom/client';
import { App } from './app';

const root = document.getElementById('root');
if (!root) throw new Error('Settings markup is missing #root');
createRoot(root).render(<App />);
