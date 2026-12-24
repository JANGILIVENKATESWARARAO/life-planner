import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'p/p-today' },
  {
    path: 'p/:pageId',
    title: 'Life Planner 2027',
    loadComponent: () => import('./pages/page-view/page-view.component').then((m) => m.PageViewComponent),
  },
  {
    path: 'settings',
    title: 'Settings · Life Planner 2027',
    loadComponent: () => import('./settings/settings-page/settings-page.component').then((m) => m.SettingsPageComponent),
  },
  { path: '**', redirectTo: 'p/p-today' },
];
