import '../src/fonts';
import '../src/style.css';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Root } from '../src/App';

createRoot(document.getElementById('root')!).render(<MemoryRouter><Root /></MemoryRouter>);
