import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { applyTheme, initialTheme } from './theme.js';

applyTheme(initialTheme(), window, false);

createRoot(document.getElementById('root')).render(<App />);
