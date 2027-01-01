import './fonts';
import './style.css';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Root } from './App';

createRoot(document.getElementById('root')!).render(<BrowserRouter><Root /></BrowserRouter>);
