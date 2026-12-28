import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'p/p-today' },
  {
    path: 'p/:pageId',
    title: 'Life Planner',
    loadComponent: () => import('./pages/page-view/page-view.component').then((m) => m.PageViewComponent),
  },
  {
    path: 'settings',
    title: 'Settings · Life Planner',
    loadComponent: () => import('./settings/settings-page/settings-page.component').then((m) => m.SettingsPageComponent),
  },
  { path: '**', redirectTo: 'p/p-today' },
];
