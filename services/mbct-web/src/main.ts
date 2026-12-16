import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './style.css';

const mountNode = document.getElementById('app');
if (!mountNode) {
  throw new Error('The application root element was not found.');
}

createRoot(mountNode).render(
  createElement(StrictMode, null, createElement(App)),
);
