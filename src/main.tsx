import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import AdminApp from './admin/AdminApp.tsx';
import './index.css';

const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
const isAdminRoute = path === '/john' || path.startsWith('/john/');

createRoot(document.getElementById('root')!).render(isAdminRoute ? <AdminApp /> : <App />);
