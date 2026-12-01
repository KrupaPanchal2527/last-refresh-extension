import { start } from './app';

// Only real HTML pages. SVG or XML files opened directly in a tab have a
// different root element, and adding an HTML element there would corrupt them.
if (document.documentElement instanceof HTMLHtmlElement) start();
