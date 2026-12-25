import { Navigate, Route, Routes } from 'react-router-dom';
import { useMe, useSpaces } from './api';
import { I18nProvider, useI18n } from './i18n';
import { LightboxHost } from './Lightbox';
import { DocsPage } from './DocsPage';
import { ListPage, SpacePage } from './ListPage';
import { Login } from './Login';
import { NotificationsPage } from './NotificationsPage';
import { SettingsPage } from './settings/SettingsPage';
import { Shell } from './Shell';

export function App() {
  const me = useMe();
  if (me.isPending) return null;
  if (me.isError && me.data === undefined) return <p className="page-message">Cannot reach the server. Start the API and reload.</p>;
  if (!me.data) return <Login />;
  return (
    <I18nProvider>
      <Routes>
        <Route element={<Shell me={me.data} />}>
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/docs/*" element={<DocsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings/:page" element={<SettingsPage me={me.data} />} />
          <Route path="/l/:listId/:view" element={<ListPage me={me.data} />} />
          <Route path="/s/:spaceId/:view" element={<SpacePage me={me.data} />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
      <LightboxHost />
    </I18nProvider>
  );
}

function Home() {
  const spaces = useSpaces();
  const { t } = useI18n();
  if (!spaces.data) return null;
  const list = spaces.data.flatMap((s) => s.lists)[0];
  if (!list) return <p className="page-message">{t('noSpaceAccess')}</p>;
  return <Navigate to={`/l/${list.code}/list`} replace />;
}
